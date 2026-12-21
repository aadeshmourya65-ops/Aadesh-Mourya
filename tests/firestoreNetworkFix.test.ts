import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  clearFormDraft,
  clearStableDraftId,
  getOrCreateStableDraftId,
  hasPersistedFormDraft,
  loadFormDraft,
  saveFormDraft,
} from '../src/utils/formDraftStorage';
import {
  executeFirestoreWithRetry,
  extractFirestoreErrorCode,
  FIREBASE_PROJECT_ID,
  FIRESTORE_DATABASE_ID,
  formatFirestorePermissionError,
  handleFirestoreError,
  isInternalAssertionError,
  isTargetIdCollisionError,
  isTransientFirestoreError,
  OperationType,
  subscribeResilientSnapshot,
} from '../src/lib/firebase';

test('formDraftStorage preserves drafts, strips huge base64 images, expires TTL, and manages stable IDs', () => {
  const key = `test_draft_${Date.now()}`;
  const hugeInline = `data:image/png;base64,${'A'.repeat(25_000)}`;
  const ok = saveFormDraft(key, {
    shopName: 'Verma Building Store',
    photoUrl: hugeInline,
    phone: '9876543210',
  });
  assert.equal(ok, true);
  assert.equal(hasPersistedFormDraft(key), true);

  const loaded = loadFormDraft<{ shopName: string; photoUrl: string; phone: string }>(key);
  assert.ok(loaded);
  assert.equal(loaded.shopName, 'Verma Building Store');
  assert.equal(loaded.phone, '9876543210');
  assert.equal(loaded.photoUrl, '');

  clearFormDraft(key);
  assert.equal(loadFormDraft(key), null);
  assert.equal(hasPersistedFormDraft(key), false);

  // TTL expiry check
  const expiredKey = `test_expired_${Date.now()}`;
  saveFormDraft(expiredKey, { a: 1 }, -10);
  assert.equal(loadFormDraft(expiredKey), null);
  assert.equal(hasPersistedFormDraft(expiredKey), false);

  // Stable ID reuse & reset
  const idScope = `shop_scope_${Date.now()}`;
  let seq = 1;
  const id1 = getOrCreateStableDraftId(idScope, () => `shop-${seq++}`);
  const id2 = getOrCreateStableDraftId(idScope, () => `shop-${seq++}`);
  assert.equal(id1, 'shop-1');
  assert.equal(id2, 'shop-1');
  clearStableDraftId(idScope);
  const id3 = getOrCreateStableDraftId(idScope, () => `shop-${seq++}`);
  assert.equal(id3, 'shop-2');
  clearStableDraftId(idScope);
});

test('formDraftStorage accurately reports failure when localStorage refuses writes', () => {
  const originalWindow = (globalThis as Record<string, unknown>).window;
  try {
    (globalThis as Record<string, unknown>).window = {
      localStorage: {
        getItem: () => null,
        setItem: () => {
          throw new Error('QuotaExceededError');
        },
        removeItem: () => {},
      },
    };
    const key = `quota_fail_${Date.now()}`;
    const saved = saveFormDraft(key, { title: 'Test Project' });
    assert.equal(saved, false);
    assert.equal(hasPersistedFormDraft(key), false);
    const msg = formatFirestorePermissionError(
      Object.assign(new Error('deadline-exceeded'), { code: 'deadline-exceeded' }),
      { localDataPreserved: saved || hasPersistedFormDraft(key) }
    );
    assert.doesNotMatch(msg, /form data is safe/i);
  } finally {
    if (originalWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = originalWindow;
    }
  }
});

test('Firebase project & database IDs match firebase-applet-config.json', () => {
  assert.equal(FIREBASE_PROJECT_ID, 'opg-marts');
  assert.equal(FIRESTORE_DATABASE_ID, 'ai-studio-opmmart-0b17adb6-6fdf-4a57-b79e-0fa825003dd8');
});

test('extractFirestoreErrorCode, isTransientFirestoreError, and formatFirestorePermissionError enforce localDataPreserved and distinguish failure classes', () => {
  const unavailErr = Object.assign(new Error('Client is offline (unavailable)'), { code: 'unavailable' });
  const timeoutErr = Object.assign(new Error('deadline-exceeded'), { code: 'deadline-exceeded' });
  const permErr = Object.assign(new Error('Missing or insufficient permissions.'), {
    code: 'permission-denied',
  });
  const authErr = Object.assign(new Error('User is unauthenticated'), { code: 'unauthenticated' });
  const exhaustedErr = Object.assign(new Error('resource-exhausted'), { code: 'resource-exhausted' });

  assert.equal(extractFirestoreErrorCode(unavailErr), 'unavailable');
  assert.equal(extractFirestoreErrorCode(timeoutErr), 'deadline-exceeded');
  assert.equal(extractFirestoreErrorCode(permErr), 'permission-denied');
  assert.equal(extractFirestoreErrorCode(authErr), 'unauthenticated');

  assert.equal(isTransientFirestoreError(unavailErr), true);
  assert.equal(isTransientFirestoreError(timeoutErr), true);
  assert.equal(isTransientFirestoreError(permErr), false);
  assert.equal(isTransientFirestoreError(authErr), false);

  // Without localDataPreserved: true, error messages MUST NOT claim form data is safe
  assert.match(formatFirestorePermissionError(permErr), /Database permission denied/);
  assert.doesNotMatch(formatFirestorePermissionError(permErr), /form data is safe/i);
  assert.doesNotMatch(
    formatFirestorePermissionError(permErr, { localDataPreserved: true }),
    /form data is safe/i
  );

  for (const err of [unavailErr, timeoutErr, authErr, exhaustedErr]) {
    assert.doesNotMatch(formatFirestorePermissionError(err), /form data is safe/i);
    assert.doesNotMatch(
      formatFirestorePermissionError(err, { localDataPreserved: false }),
      /form data is safe/i
    );
    assert.match(
      formatFirestorePermissionError(err, { localDataPreserved: true }),
      /form data is safe/i
    );
  }

  assert.match(formatFirestorePermissionError(unavailErr), /Network connection interrupted/);
  assert.match(formatFirestorePermissionError(timeoutErr), /Request timed out/);
  assert.match(formatFirestorePermissionError(authErr), /sign-in session expired/i);
});

test('handleFirestoreError attaches structured FirestoreErrorInfo JSON and error code', () => {
  const err = Object.assign(new Error('Missing or insufficient permissions.'), {
    code: 'permission-denied',
  });
  let caught: (Error & { code?: string }) | null = null;
  try {
    handleFirestoreError(err, OperationType.CREATE, 'shops/s1/materials/m1');
  } catch (e) {
    caught = e as Error & { code?: string };
  }
  assert.ok(caught);
  assert.equal(caught.code, 'permission-denied');
  const parsed = JSON.parse(caught.message);
  assert.equal(parsed.errorCode, 'permission-denied');
  assert.equal(parsed.operationType, 'create');
  assert.equal(parsed.path, 'shops/s1/materials/m1');
});

test('executeFirestoreWithRetry retries transient failures, avoids retrying permission-denied, deduplicates concurrent calls, and confirms pending writes', async () => {
  let attempts = 0;
  let confirmed = 0;
  const res = await executeFirestoreWithRetry(
    async () => {
      attempts++;
      if (attempts < 3) {
        throw Object.assign(new Error('Network unavailable'), { code: 'unavailable' });
      }
      return 'saved-ok';
    },
    {
      maxRetries: 3,
      baseDelayMs: 5,
      confirmServerWrite: true,
      waitForPendingWritesFn: async () => {
        confirmed++;
      },
    }
  );
  assert.equal(res, 'saved-ok');
  assert.equal(attempts, 3);
  assert.equal(confirmed, 1);

  let permAttempts = 0;
  await assert.rejects(
    executeFirestoreWithRetry(
      async () => {
        permAttempts++;
        throw Object.assign(new Error('Missing or insufficient permissions.'), {
          code: 'permission-denied',
        });
      },
      { maxRetries: 3, baseDelayMs: 5 }
    )
  );
  assert.equal(permAttempts, 1);

  let singleFlightCount = 0;
  const key = `dedup_${Date.now()}`;
  const [a, b] = await Promise.all([
    executeFirestoreWithRetry(
      async () => {
        singleFlightCount++;
        await new Promise((r) => setTimeout(r, 20));
        return 'shared';
      },
      { operationKey: key }
    ),
    executeFirestoreWithRetry(
      async () => {
        singleFlightCount++;
        return 'duplicate-should-not-run';
      },
      { operationKey: key }
    ),
  ]);
  assert.equal(a, 'shared');
  assert.equal(b, 'shared');
  assert.equal(singleFlightCount, 1);
});

test('executeFirestoreWithRetry confirms save via verifyServerWritten even if global waitForPendingWrites stalls', async () => {
  let fnCalls = 0;
  let verifyChecks = 0;
  const phases: string[] = [];

  const result = await executeFirestoreWithRetry(
    async () => {
      fnCalls++;
      return 'doc-committed';
    },
    {
      maxRetries: 1,
      baseDelayMs: 5,
      timeoutMs: 1500,
      confirmTimeoutMs: 4800,
      confirmServerWrite: true,
      // Global queue hangs longer than confirmTimeoutMs (simulating an unrelated stalled write)
      waitForPendingWritesFn: () => new Promise(() => {}),
      verifyServerWritten: async () => {
        verifyChecks++;
        return verifyChecks >= 1;
      },
      onStatusChange: (phase) => phases.push(phase),
    }
  );

  assert.equal(result, 'doc-committed');
  assert.equal(fnCalls, 1);
  assert.ok(verifyChecks >= 1);
  assert.deepEqual(phases, ['writing', 'confirming', 'confirmed']);
});

test('executeFirestoreWithRetry does NOT duplicate fn() calls when confirmation fails transiently and retries with exponential backoff', async () => {
  let fnCalls = 0;
  let confirmCalls = 0;
  const retryDelays: number[] = [];
  const phases: string[] = [];

  const result = await executeFirestoreWithRetry(
    async () => {
      fnCalls++;
      return 'idempotent-result';
    },
    {
      maxRetries: 2,
      baseDelayMs: 10,
      confirmTimeoutMs: 1000,
      confirmServerWrite: true,
      waitForPendingWritesFn: async () => {
        confirmCalls++;
        if (confirmCalls === 1) {
          throw Object.assign(new Error('Timed out (deadline-exceeded)'), {
            code: 'deadline-exceeded',
          });
        }
      },
      onRetry: (_attempt, _err, delayMs) => retryDelays.push(delayMs),
      onStatusChange: (phase) => phases.push(phase),
    }
  );

  assert.equal(result, 'idempotent-result');
  assert.equal(fnCalls, 1, 'fn() must run only once once queued locally');
  assert.equal(confirmCalls, 2);
  assert.equal(retryDelays.length, 1);
  assert.ok(retryDelays[0] >= 10);
  assert.deepEqual(phases, ['writing', 'confirming', 'retrying', 'confirming', 'confirmed']);
});

test('executeFirestoreWithRetry rejects honestly with deadline-exceeded when both waitForPendingWrites and verifyServerWritten fail', async () => {
  const phases: string[] = [];
  await assert.rejects(
    executeFirestoreWithRetry(
      async () => 'queued-only',
      {
        maxRetries: 1,
        baseDelayMs: 5,
        timeoutMs: 1200,
        confirmTimeoutMs: 60,
        confirmServerWrite: true,
        waitForPendingWritesFn: () => new Promise(() => {}),
        verifyServerWritten: async () => false,
        onStatusChange: (phase) => phases.push(phase),
      }
    ),
    (err: unknown) => extractFirestoreErrorCode(err) === 'deadline-exceeded'
  );
  assert.equal(phases[phases.length - 1], 'failed');
});

test('Target ID collision errors are detected, classified as transient, formatted safely, and excluded from genuine document already-exists conflicts', async () => {
  const targetErr = Object.assign(new Error('Target ID already exists: 1002'), {
    code: 'already-exists',
  });
  const docAlreadyExistsErr = Object.assign(new Error('Document already exists at shops/s1'), {
    code: 'already-exists',
  });

  assert.equal(isTargetIdCollisionError(targetErr), true);
  assert.equal(isTargetIdCollisionError('Target ID already exists: 1004'), true);
  assert.equal(isTargetIdCollisionError(docAlreadyExistsErr), false);

  let wrappedTargetErr: unknown;
  try {
    handleFirestoreError(targetErr, OperationType.WRITE, 'users/u1');
  } catch (e) {
    wrappedTargetErr = e;
  }
  assert.equal(isTargetIdCollisionError(wrappedTargetErr), true);
  assert.equal(isTransientFirestoreError(wrappedTargetErr), true);

  assert.equal(isTransientFirestoreError(targetErr), true);
  assert.equal(isTransientFirestoreError(docAlreadyExistsErr), false);

  assert.doesNotMatch(formatFirestorePermissionError(targetErr), /form data is safe/i);
  assert.match(formatFirestorePermissionError(targetErr), /reconnecting/i);
  assert.match(
    formatFirestorePermissionError(targetErr, { localDataPreserved: true }),
    /form data is safe/i
  );

  let retryAttempts = 0;
  const retryResult = await executeFirestoreWithRetry(
    async () => {
      retryAttempts++;
      if (retryAttempts === 1) {
        throw Object.assign(new Error('Target ID already exists: 1010'), {
          code: 'already-exists',
        });
      }
      return 'recovered';
    },
    { maxRetries: 2, baseDelayMs: 5 }
  );
  assert.equal(retryResult, 'recovered');
  assert.equal(retryAttempts, 2);
});

test('subscribeResilientSnapshot auto-recovers WatchStream target ID collisions and forwards genuine permission-denied immediately', async () => {
  let attachCalls = 0;
  let recoverCalls = 0;
  let recoveredCallbackCalls = 0;
  let errorCallbackCalls = 0;
  const received: unknown[] = [];

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for listener recovery')), 2000);
    const unsub = subscribeResilientSnapshot(
      {} as never,
      (snap) => {
        received.push(snap);
        clearTimeout(timer);
        unsub();
        resolve();
      },
      () => {
        errorCallbackCalls++;
      },
      {
        maxTargetRetries: 3,
        baseDelayMs: 10,
        recoverStreamFn: async () => {
          recoverCalls++;
          return true;
        },
        onRecovered: () => {
          recoveredCallbackCalls++;
        },
        subscribeFn: (onNext, onErr) => {
          attachCalls++;
          if (attachCalls <= 2) {
            queueMicrotask(() =>
              onErr(
                Object.assign(new Error(`Target ID already exists: ${1004 + attachCalls * 2}`), {
                  code: 'already-exists',
                })
              )
            );
          } else {
            queueMicrotask(() => onNext({ docs: [{ id: 'shop-1' }] }));
          }
          return () => {};
        },
      }
    );
  });

  assert.equal(attachCalls, 3);
  assert.equal(recoverCalls, 2);
  assert.equal(recoveredCallbackCalls, 1);
  assert.equal(errorCallbackCalls, 0);
  assert.equal(received.length, 1);

  // Genuine permission-denied must fail immediately without calling recoverStreamFn
  let permRecoverCalls = 0;
  let permErrorReceived: unknown = null;
  await new Promise<void>((resolve) => {
    const unsub = subscribeResilientSnapshot(
      {} as never,
      () => {},
      (err) => {
        permErrorReceived = err;
        unsub();
        resolve();
      },
      {
        recoverStreamFn: async () => {
          permRecoverCalls++;
          return true;
        },
        subscribeFn: (_onNext, onErr) => {
          queueMicrotask(() =>
            onErr(
              Object.assign(new Error('Missing or insufficient permissions.'), {
                code: 'permission-denied',
              })
            )
          );
          return () => {};
        },
      }
    );
  });
  assert.equal(permRecoverCalls, 0);
  assert.equal(extractFirestoreErrorCode(permErrorReceived), 'permission-denied');
});

test('all Firestore service listeners use subscribeResilientSnapshot and avoid unguarded enableNetwork spam', () => {
  const serviceFiles = [
    'src/services/firestoreService.ts',
    'src/services/adminFirestoreService.ts',
    'src/services/distributorFirestoreService.ts',
    'src/services/fcmFirestoreService.ts',
  ];
  for (const rel of serviceFiles) {
    const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf-8');
    assert.doesNotMatch(src, /\bonSnapshot\(/, `${rel} must use subscribeResilientSnapshot instead of raw onSnapshot`);
    assert.match(src, /subscribeResilientSnapshot\(/, `${rel} must wire subscribeResilientSnapshot`);
  }

  const firebaseLibSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/firebase.ts'), 'utf-8');
  assert.doesNotMatch(
    firebaseLibSrc,
    /window\.addEventListener\('online'[\s\S]{0,180}enableNetwork\(/,
    'window online listener must not unconditionally spam enableNetwork(db)'
  );
  assert.doesNotMatch(
    firebaseLibSrc,
    /persistentMultipleTabManager\(/,
    'Firestore init must use memoryLocalCache() instead of persistentMultipleTabManager() to avoid ca9/b815 assertions'
  );
  assert.doesNotMatch(
    firebaseLibSrc,
    /await\s+disableNetwork\(/,
    'recoverFirestoreWatchStream must not call disableNetwork(db) while active onSnapshot listeners are mounted'
  );
});

test('isInternalAssertionError detects Firestore 13.4.0 b815/ca9 crashes, disables retries, and hides minified stack traces', () => {
  const assertionErr = new Error(
    'FIRESTORE (13.4.0) INTERNAL ASSERTION FAILED: Unexpected state (ID: b815) CONTEXT: {"VE":"Error: FIRESTORE (13.4.0) INTERNAL ASSERTION FAILED: Unexpected state (ID: ca9) CONTEXT: {\\"We\\":-1,\\"targetId\\":1046}\\n at su (https://opg-mart.vercel.app/assets/vendor-firebase-SME7vPFN.js:24:15416)"}'
  );
  assert.equal(isInternalAssertionError(assertionErr), true);
  assert.equal(isTransientFirestoreError(assertionErr), false);

  const formatted = formatFirestorePermissionError(assertionErr);
  assert.match(formatted, /reload the page/i);
  assert.doesNotMatch(formatted, /vendor-firebase|INTERNAL ASSERTION|targetId/i);

  const formattedDraft = formatFirestorePermissionError(assertionErr, { localDataPreserved: true });
  assert.match(formattedDraft, /form data is safe/i);
  assert.match(formattedDraft, /reload the page/i);

  assert.equal(isInternalAssertionError(new Error('Target ID already exists: 1002')), false);
  assert.equal(isInternalAssertionError(new Error('Missing or insufficient permissions.')), false);
});
