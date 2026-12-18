import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FolderKanban,
  Globe,
  Image as ImageIcon,
  Info,
  Link2,
  Loader2,
  MapPin,
  PenLine,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Truck,
  User,
  X,
} from 'lucide-react';
import { translateProjectStatus, useLanguage } from '../i18n';
import {
  formatFirestorePermissionError,
  formatStorageUploadError,
  uploadProductPhotosToStorage,
} from '../lib/firebase';
import {
  clearFormDraft,
  clearStableDraftId,
  getOrCreateStableDraftId,
  hasPersistedFormDraft,
  loadFormDraft,
  saveFormDraft,
} from '../utils/formDraftStorage';
import {
  MaterialItem,
  ProductSpecification,
  ProductVariant,
  ProjectItem,
  RentalSettings,
} from '../types/opm';
import {
  AiScannedProductResult,
  type AiUploadServiceStatus,
  type BarcodeCatalogLookupResult,
  analyzeProductLinkWithAi,
  batchEnhanceProductPhotos,
  fetchAiUploadCapabilities,
  lookupBarcodeCatalog,
  removeBackgroundAndEnhanceViaServer,
  scanProductPhotosWithAi,
} from '../utils/aiProductScan';
import {
  calculateProductGstPricing,
  resolveStoredProductGstPricing,
  suggestGstClassification,
} from '../utils/gstCalculator';
import {
  ALL_SUPPORTED_BARCODE_FORMATS,
  encodeCode128BSvg,
  generateCustomSkuCode,
  normalizeBarcodeOrSku,
  type UniversalBarcodeFormat,
  validateAndClassifyUniversalBarcode,
} from '../utils/barcodeFormats';
import {
  detectDuplicateBarcodeOrSku,
  generateUniqueDocId,
  linkBarcodeToExistingFirebaseProduct,
} from '../services/firestoreService';
import {
  recalculateVariantPricing,
  resolveEffectiveVariantStock,
} from '../utils/productVariants';
import {
  SHOP_CATEGORIES,
  getProductFormConfig,
  resolveCategoryIdFromShopType,
} from '../utils/shopCategories';
import {
  type GeneratedStudioShot,
  buildSingleBatchStudioShot,
  generateStudioCatalogShoot,
} from '../utils/studioPhotoshootProcessor';
import {
  MAX_PRODUCT_PHOTOS,
  UNIVERSAL_CATEGORY_LIST,
  buildEmptySpecsForCategory,
  getProductGalleryUrls,
  resolveUniversalCategoryProfile,
} from '../utils/universalProductCategory';
import { AiPhotoshootStudio } from './AiPhotoshootStudio';
import { MaterialArtwork, ProjectArtwork } from './Illustrations';
import { LiveBarcodeScanner } from './LiveBarcodeScanner';
import { ProductGstCalculatorCard } from './ProductGstCalculatorCard';
import {
  type DraftProductVariant,
  ProductVariantsEditor,
} from './ProductVariantsEditor';
import { ShopCategorySelector } from './ShopCategorySelector';

interface MyProjectsViewProps {
  projects: ProjectItem[];
  hasMoreProjects?: boolean;
  loadingMoreProjects?: boolean;
  onLoadMoreProjects?: () => Promise<void> | void;
  defaultCustomerName?: string;
  defaultAddress?: string;
  onAddProject: (project: ProjectItem) => Promise<void> | void;
  onUpdateProject: (project: ProjectItem) => Promise<void> | void;
  onDeleteProject?: (project: ProjectItem) => Promise<void> | void;
}

export const MyProjectsView: React.FC<MyProjectsViewProps> = ({
  projects,
  hasMoreProjects = false,
  loadingMoreProjects = false,
  onLoadMoreProjects,
  defaultCustomerName = '',
  defaultAddress = '',
  onAddProject,
  onUpdateProject,
  onDeleteProject,
}) => {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const [search, setSearch] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedProject, setSelectedProject] = useState<ProjectItem | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [projectPendingDelete, setProjectPendingDelete] = useState<ProjectItem | null>(null);
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(null);
  const [savingProject, setSavingProject] = useState(false);
  const [actionError, setActionError] = useState('');
  const savingProjectRef = useRef(false);
  const projDraftKey = 'project_form:new';
  const projIdScope = 'project_id:new';
  const initialProjDraft = loadFormDraft<{
    title?: string;
    customer?: string;
    address?: string;
    area?: string;
    floors?: string;
    artworkType?: 'dream-home' | 'shop-construction';
  }>(projDraftKey);
  const draftProjectIdRef = useRef<string>(
    getOrCreateStableDraftId(projIdScope, () => generateUniqueDocId('proj'))
  );

  const [newTitle, setNewTitle] = useState(initialProjDraft?.title || '');
  const [newCustomer, setNewCustomer] = useState(initialProjDraft?.customer || defaultCustomerName);
  const [newAddress, setNewAddress] = useState(initialProjDraft?.address || defaultAddress);
  const [newArea, setNewArea] = useState(initialProjDraft?.area || '2400');
  const [newFloors, setNewFloors] = useState(initialProjDraft?.floors || 'G+1');
  const [newType, setNewType] = useState<'dream-home' | 'shop-construction'>(
    initialProjDraft?.artworkType || 'dream-home'
  );

  useEffect(() => {
    if (!newTitle && !newAddress && !newCustomer) return;
    saveFormDraft(projDraftKey, {
      title: newTitle,
      customer: newCustomer,
      address: newAddress,
      area: newArea,
      floors: newFloors,
      artworkType: newType,
    });
  }, [projDraftKey, newTitle, newCustomer, newAddress, newArea, newFloors, newType]);

  const filtered = projects.filter(
    (p) =>
      p.title.toLowerCase().includes(search.toLowerCase()) ||
      p.customerName.toLowerCase().includes(search.toLowerCase()) ||
      p.address.toLowerCase().includes(search.toLowerCase())
  );

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || savingProjectRef.current || savingProject) return;
    savingProjectRef.current = true;
    setActionError('');
    setSavingProject(true);
    const localSaved = saveFormDraft(projDraftKey, {
      title: newTitle,
      customer: newCustomer,
      address: newAddress,
      area: newArea,
      floors: newFloors,
      artworkType: newType,
    });
    const stableProjectId = getOrCreateStableDraftId(
      projIdScope,
      () => draftProjectIdRef.current || generateUniqueDocId('proj')
    );
    draftProjectIdRef.current = stableProjectId;
    const todayLabel = new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const item: ProjectItem = {
      id: stableProjectId,
      ownerUid: '',
      title: newTitle.trim(),
      status: 'Active',
      customerName: newCustomer.trim() || defaultCustomerName || (isHi ? 'परियोजना मालिक' : 'Project Owner'),
      address: newAddress.trim() || defaultAddress || (isHi ? 'साइट पता' : 'Site Address'),
      areaSqFt: Number(newArea) || 2000,
      floors: newFloors.trim() || 'G+1',
      startDate: todayLabel,
      artworkType: newType,
      materialsSummary: {
        cementBags: 40,
        bricksPcs: 8000,
        steelTons: 1,
      },
      estimatedBudget: 350000,
      progressPercent: 15,
    };
    try {
      await onAddProject(item);
      clearFormDraft(projDraftKey);
      clearStableDraftId(projIdScope);
      draftProjectIdRef.current = getOrCreateStableDraftId(
        projIdScope,
        () => generateUniqueDocId('proj')
      );
      setNewTitle('');
      setShowAddModal(false);
    } catch (err) {
      const localDataPreserved = localSaved || hasPersistedFormDraft(projDraftKey);
      setActionError(
        formatFirestorePermissionError(err, { localDataPreserved }) || t('projects.saveError')
      );
    } finally {
      savingProjectRef.current = false;
      setSavingProject(false);
    }
  };

  const handleConfirmIndividualDelete = async () => {
    if (!projectPendingDelete || !onDeleteProject || deletingProjectId) return;
    const target = projectPendingDelete;
    setActionError('');
    setDeletingProjectId(target.id);
    try {
      await onDeleteProject(target);
      if (selectedProject?.id === target.id) {
        setSelectedProject(null);
      }
      setProjectPendingDelete(null);
    } catch (err) {
      setActionError(formatFirestorePermissionError(err) || t('projects.deleteError'));
    } finally {
      setDeletingProjectId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Search & Add Project Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('projects.searchPlaceholder')}
            className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-sm text-slate-900 outline-none focus:border-[#1565C0] shadow-sm"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setActionError('');
            setShowAddModal(true);
          }}
          className="px-4 min-h-[44px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm flex items-center justify-center gap-1.5 shadow-sm cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{t('projects.addBtn')}</span>
        </button>
      </div>

      {actionError && !showAddModal && !projectPendingDelete && !selectedProject && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-700">
          {actionError}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-2.5 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-[#EAF3FF] text-[#1565C0] flex items-center justify-center mx-auto">
            <FolderKanban className="w-6 h-6" />
          </div>
          <h3 className="font-display font-bold text-base text-slate-900">
            {t('projects.emptyTitle')}
          </h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {t('projects.emptySub')}
          </p>
        </div>
      ) : (
      /* Projects Grid */
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((project) => (
          <div
            key={project.id}
            data-project-card-id={project.id}
            className="bg-white rounded-3xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between space-y-3"
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <h3 className="font-display font-extrabold text-base text-slate-900 truncate">
                  {project.title}
                </h3>
                <span
                  className={`shrink-0 text-[11px] font-bold px-2.5 py-0.5 rounded-lg ${
                    project.status === 'Completed'
                      ? 'bg-blue-100 text-blue-800'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {translateProjectStatus(project.status, language)}
                </span>
              </div>

              <div className="rounded-2xl overflow-hidden border border-slate-200 h-36 mb-3">
                <ProjectArtwork type={project.artworkType} className="w-full h-full object-cover" />
              </div>

              <div className="space-y-1 text-xs text-slate-600">
                <p className="font-semibold text-slate-800">
                  {t('projects.customerLabel')} <span className="font-bold">{project.customerName}</span>
                </p>
                <p className="flex items-start gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>{project.address}</span>
                </p>
                <p className="text-slate-700 font-semibold tabular-nums pt-0.5">
                  <Building2 className="w-3.5 h-3.5 inline mr-1 text-[#1565C0]" />
                  {project.areaSqFt.toLocaleString('en-IN')} {t('projects.sqFtUnit')} &nbsp;|&nbsp; {project.floors}
                </p>
              </div>

              {/* Material Breakdown Row */}
              <div className="grid grid-cols-3 gap-2 mt-3 p-2.5 rounded-2xl bg-slate-50 border border-slate-100">
                <div className="text-center">
                  <div className="text-[11px] text-slate-500">{t('projects.materialCol')}</div>
                  <div className="text-xs font-bold text-slate-900 tabular-nums">
                    {project.materialsSummary.cementBags} {t('projects.bagsUnit')}
                  </div>
                </div>
                <div className="text-center border-x border-slate-200">
                  <div className="text-[11px] text-slate-500">{t('projects.bricksCol')}</div>
                  <div className="text-xs font-bold text-slate-900 tabular-nums">
                    {project.materialsSummary.bricksPcs.toLocaleString('en-IN')} {t('projects.pcsUnit')}
                  </div>
                </div>
                <div className="text-center">
                  <div className="text-[11px] text-slate-500">{t('projects.steelCol')}</div>
                  <div className="text-xs font-bold text-slate-900 tabular-nums">
                    {project.materialsSummary.steelTons} {t('projects.tonUnit')}
                  </div>
                </div>
              </div>

              <div className="mt-2.5 flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  {t('projects.startDateLabel')} <strong className="text-slate-800 tabular-nums">{project.startDate}</strong>
                </span>
                <span className="text-[#1565C0] font-bold tabular-nums">
                  {t('projects.donePct', { pct: project.progressPercent })}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setActionError('');
                  setSelectedProject(project);
                  setEditMode(false);
                }}
                className="flex-1 min-h-[40px] rounded-xl border border-[#1565C0] text-[#1565C0] hover:bg-[#EAF3FF] font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
              >
                <span>{t('projects.viewDetails')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setActionError('');
                  setSelectedProject(project);
                  setEditMode(true);
                }}
                className="flex-1 min-h-[40px] rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-xs cursor-pointer"
              >
                {t('common.update')}
              </button>
              {onDeleteProject && (
                <button
                  type="button"
                  onClick={() => {
                    setActionError('');
                    setProjectPendingDelete(project);
                  }}
                  aria-label={`${t('projects.deleteBtn')} ${project.title}`}
                  title={t('projects.deleteBtn')}
                  className="min-h-[40px] px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold text-xs flex items-center justify-center gap-1 shrink-0 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('projects.deleteBtn')}</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      )}

      {hasMoreProjects && onLoadMoreProjects && (
        <div className="pt-1">
          <button
            type="button"
            disabled={loadingMoreProjects}
            onClick={() => void onLoadMoreProjects()}
            className="w-full py-2.5 rounded-2xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[#1565C0] font-bold text-xs cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {loadingMoreProjects && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>
              {loadingMoreProjects
                ? t('common.loading') || 'Loading...'
                : isHi
                  ? 'और प्रोजेक्ट लोड करें'
                  : 'Load More Projects'}
            </span>
          </button>
        </div>
      )}

      {/* Add Project Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateProject}
            className="bg-white rounded-3xl max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-slate-900">{t('projects.modalTitle')}</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-500">{t('projects.fieldTitle')}</span>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={t('projects.fieldTitlePh')}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold outline-none focus:border-[#1565C0]"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-500">{t('projects.fieldCustomer')}</span>
                  <input
                    type="text"
                    value={newCustomer}
                    onChange={(e) => setNewCustomer(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-500">{t('projects.fieldType')}</span>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as 'dream-home' | 'shop-construction')}
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold outline-none"
                  >
                    <option value="dream-home">{t('projects.typeHome')}</option>
                    <option value="shop-construction">{t('projects.typeShop')}</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-500">{t('projects.fieldArea')}</span>
                  <input
                    type="number"
                    value={newArea}
                    onChange={(e) => setNewArea(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold outline-none tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-500">{t('projects.fieldFloors')}</span>
                  <input
                    type="text"
                    value={newFloors}
                    onChange={(e) => setNewFloors(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold outline-none"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-slate-500">{t('projects.fieldAddress')}</span>
                <input
                  type="text"
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold outline-none"
                />
              </label>
            </div>

            {actionError && (
              <div className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl flex items-center justify-between gap-2">
                <span>{actionError}</span>
                <button
                  type="submit"
                  disabled={savingProject}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-60"
                >
                  {isHi ? 'दोबारा प्रयास करें' : 'Retry'}
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={savingProject}
              className="w-full min-h-[46px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {savingProject && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{savingProject ? t('common.saving') : t('projects.createBtn')}</span>
            </button>
          </form>
        </div>
      )}

      {/* Project Details / Update Modal */}
      {selectedProject && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-slate-900">
                {editMode ? t('projects.updateProgressTitle') : selectedProject.title}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedProject(null)}
                className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden border border-slate-200 h-32">
              <ProjectArtwork type={selectedProject.artworkType} className="w-full h-full object-cover" />
            </div>

            {editMode ? (
              <div className="space-y-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-500">{t('projects.statusLabel')}</span>
                  <select
                    value={selectedProject.status}
                    onChange={(e) =>
                      setSelectedProject({
                        ...selectedProject,
                        status: e.target.value as ProjectItem['status'],
                      })
                    }
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
                  >
                    <option value="Active">{translateProjectStatus('Active', language)}</option>
                    <option value="In Progress">{translateProjectStatus('In Progress', language)}</option>
                    <option value="Completed">{translateProjectStatus('Completed', language)}</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-500">
                    {t('projects.progressSliderLabel', { pct: selectedProject.progressPercent })}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={selectedProject.progressPercent}
                    onChange={(e) =>
                      setSelectedProject({
                        ...selectedProject,
                        progressPercent: Number(e.target.value),
                      })
                    }
                    className="w-full accent-[#1565C0] mt-1"
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('projects.cementBagsField')}</span>
                    <input
                      type="number"
                      value={selectedProject.materialsSummary.cementBags}
                      onChange={(e) =>
                        setSelectedProject({
                          ...selectedProject,
                          materialsSummary: {
                            ...selectedProject.materialsSummary,
                            cementBags: Number(e.target.value) || 0,
                          },
                        })
                      }
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-500">{t('projects.steelTonsField')}</span>
                    <input
                      type="number"
                      step="0.5"
                      value={selectedProject.materialsSummary.steelTons}
                      onChange={(e) =>
                        setSelectedProject({
                          ...selectedProject,
                          materialsSummary: {
                            ...selectedProject.materialsSummary,
                            steelTons: Number(e.target.value) || 0,
                          },
                        })
                      }
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold tabular-nums"
                    />
                  </label>
                </div>

                {actionError && (
                  <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                    {actionError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={savingProject}
                  onClick={async () => {
                    if (savingProjectRef.current || savingProject) return;
                    savingProjectRef.current = true;
                    setActionError('');
                    setSavingProject(true);
                    try {
                      await onUpdateProject(selectedProject);
                      setSelectedProject(null);
                    } catch (err) {
                      setActionError(formatFirestorePermissionError(err) || t('projects.saveError'));
                    } finally {
                      savingProjectRef.current = false;
                      setSavingProject(false);
                    }
                  }}
                  className="w-full min-h-[46px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {savingProject && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {savingProject
                      ? t('common.saving')
                      : actionError
                        ? isHi
                          ? 'दोबारा प्रयास करें'
                          : 'Retry Save Changes'
                        : t('projects.saveChangesBtn')}
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-3 text-sm">
                <div className="flex items-center gap-2 text-slate-700">
                  <User className="w-4 h-4 text-[#1565C0]" />
                  <span>{t('projects.ownerPrefix')} <strong>{selectedProject.customerName}</strong></span>
                </div>
                <div className="flex items-start gap-2 text-slate-700">
                  <MapPin className="w-4 h-4 text-[#1565C0] shrink-0 mt-0.5" />
                  <span>{selectedProject.address}</span>
                </div>
                <div className="bg-slate-50 rounded-2xl p-3 border border-slate-100 space-y-2">
                  <div className="flex justify-between text-xs font-semibold">
                    <span>{t('projects.siteProgress')}</span>
                    <span className="tabular-nums text-[#1565C0]">{selectedProject.progressPercent}%</span>
                  </div>
                  <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#1565C0] rounded-full"
                      style={{ width: `${selectedProject.progressPercent}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-slate-600 pt-1 tabular-nums">
                    <span>{t('projects.estBudgetLabel')} ₹{selectedProject.estimatedBudget.toLocaleString('en-IN')}</span>
                    <span>{t('projects.startPrefix')} {selectedProject.startDate}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditMode(true)}
                  className="w-full min-h-[44px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm cursor-pointer"
                >
                  {t('projects.editProgressBtn')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Individual Project Delete Confirmation Popup */}
      {projectPendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-project-dialog-title"
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <h3
                  id="delete-project-dialog-title"
                  className="font-display font-bold text-base text-slate-900"
                >
                  {t('projects.deleteConfirmTitle')}
                </h3>
                <p className="text-sm font-semibold text-slate-700 leading-snug">
                  {t('projects.deleteConfirmMessage')}
                </p>
                <p className="text-xs font-bold text-slate-500 truncate pt-0.5">
                  {projectPendingDelete.title}
                </p>
              </div>
            </div>

            {actionError && (
              <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                {actionError}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={Boolean(deletingProjectId)}
                onClick={() => {
                  setActionError('');
                  setProjectPendingDelete(null);
                }}
                className="min-h-[44px] rounded-2xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-sm cursor-pointer disabled:opacity-60"
              >
                {t('projects.cancelBtn')}
              </button>
              <button
                type="button"
                disabled={Boolean(deletingProjectId)}
                onClick={() => void handleConfirmIndividualDelete()}
                className="min-h-[44px] rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {deletingProjectId ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t('projects.deletingBtn')}</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>{t('projects.confirmDeleteBtn')}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface AddMaterialViewProps {
  shopId: string;
  ownerUid: string;
  shopName: string;
  shopType?: string;
  existingMaterials?: MaterialItem[];
  editingMaterial?: MaterialItem | null;
  onCancelEdit?: () => void;
  onUpdateShopCategory?: (nextCategory: string) => Promise<void> | void;
  onSaveMaterial: (material: MaterialItem) => Promise<void> | void;
  onViewMyShop?: () => void;
}

type UploadEntryMode = 'photo-ai' | 'barcode' | 'manual';

const UNIVERSAL_PRODUCT_CATEGORIES = UNIVERSAL_CATEGORY_LIST;

const UNIVERSAL_UNITS = [
  'Piece',
  'Packet',
  'Pack',
  'Bag',
  'Kg',
  '500g',
  '250g',
  'Ton',
  'Litre',
  '500ml',
  'Bottle',
  'Strip',
  'Box',
  'Pair',
  'Set',
  'Dozen',
  'Meter',
  'Feet',
  'Sq.Ft',
  'Plate',
];

interface DraftProductPhoto {
  id: string;
  previewUrl: string;
  file?: File;
  existingUrl?: string;
}

export const AddMaterialView: React.FC<AddMaterialViewProps> = ({
  shopId,
  ownerUid,
  shopName,
  shopType,
  existingMaterials = [],
  editingMaterial = null,
  onCancelEdit,
  onUpdateShopCategory,
  onSaveMaterial,
  onViewMyShop,
}) => {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const [entryMode, setEntryMode] = useState<UploadEntryMode>('photo-ai');
  const [selectedShopCat, setSelectedShopCat] = useState<string>(shopType || '');
  const formConfig = useMemo(
    () => getProductFormConfig(selectedShopCat || shopType, language),
    [selectedShopCat, shopType, language]
  );
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [changingCategory, setChangingCategory] = useState(false);

  const [type, setType] = useState<string>(editingMaterial?.type || formConfig.defaultProductType || '');
  const [subcategory, setSubcategory] = useState<string>(editingMaterial?.subcategory || '');
  const [company, setCompany] = useState<string>(editingMaterial?.brand || editingMaterial?.company || '');
  const [model, setModel] = useState<string>(editingMaterial?.model || '');
  const [itemName, setItemName] = useState<string>(editingMaterial?.name || '');
  const [barcode, setBarcode] = useState<string>(editingMaterial?.barcode || '');
  const [sku, setSku] = useState<string>(editingMaterial?.sku || '');
  const [barcodeFormat, setBarcodeFormat] = useState<string>(editingMaterial?.barcodeFormat || '');
  const [mrp, setMrp] = useState<string>(
    editingMaterial?.mrp && editingMaterial.mrp > 0 ? String(editingMaterial.mrp) : ''
  );
  const [color, setColor] = useState<string>(editingMaterial?.color || '');
  const [materialText, setMaterialText] = useState<string>(editingMaterial?.material || '');
  const [sizeText, setSizeText] = useState<string>(editingMaterial?.size || '');
  const [weightText, setWeightText] = useState<string>(editingMaterial?.weight || '');
  const [variant, setVariant] = useState<string>(editingMaterial?.variant || '');
  const [quantityLabel, setQuantityLabel] = useState<string>(editingMaterial?.quantityLabel || '');
  const [packagingDetails, setPackagingDetails] = useState<string>(
    editingMaterial?.packagingDetails || ''
  );
  const [additionalInfo, setAdditionalInfo] = useState<string>(
    editingMaterial?.additionalInfo || ''
  );
  const [productSourceUrl, setProductSourceUrl] = useState<string>(
    editingMaterial?.productSourceUrl || ''
  );
  const [unit, setUnit] = useState<string>(editingMaterial?.unit || formConfig.defaultUnit || 'Piece');
  const [purchaseRate, setPurchaseRate] = useState<string>(
    editingMaterial && editingMaterial.purchaseRate > 0 ? String(editingMaterial.purchaseRate) : ''
  );
  const initialResolvedGst = editingMaterial
    ? resolveStoredProductGstPricing(editingMaterial)
    : null;
  const [saleRate, setSaleRate] = useState<string>(
    initialResolvedGst
      ? String(
          initialResolvedGst.gstInclusive
            ? initialResolvedGst.finalPrice
            : initialResolvedGst.basePrice
        )
      : ''
  );
  const [stock, setStock] = useState<string>(
    editingMaterial ? String(editingMaterial.stock) : formConfig.defaultStock || '25'
  );
  const [gstPercent, setGstPercent] = useState<string>(
    initialResolvedGst ? String(initialResolvedGst.gstPercent) : formConfig.defaultGst || '0'
  );
  const [gstInclusive, setGstInclusive] = useState<boolean>(
    initialResolvedGst ? initialResolvedGst.gstInclusive : false
  );
  const [gstClassification, setGstClassification] = useState<string>(
    editingMaterial?.gstClassification || ''
  );
  const [hsnCode, setHsnCode] = useState<string>(editingMaterial?.hsnCode || '');
  const [description, setDescription] = useState<string>(editingMaterial?.description || '');
  const [features, setFeatures] = useState<string[]>(editingMaterial?.features || []);
  const [newFeatureDraft, setNewFeatureDraft] = useState('');
  const [specifications, setSpecifications] = useState<ProductSpecification[]>(() =>
    buildEmptySpecsForCategory(
      editingMaterial?.type || formConfig.defaultProductType || '',
      editingMaterial?.specifications || []
    )
  );
  const [deliveryAvailable, setDeliveryAvailable] = useState<boolean>(
    editingMaterial?.deliveryAvailable !== false
  );
  const [photos, setPhotos] = useState<DraftProductPhoto[]>(() =>
    getProductGalleryUrls(editingMaterial).map((url, idx) => ({
      id: `existing-${idx}-${Date.now()}`,
      previewUrl: url,
      existingUrl: url,
    }))
  );
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [fieldsRequiringConfirmation, setFieldsRequiringConfirmation] = useState<string[]>(
    editingMaterial?.fieldsRequiringConfirmation || []
  );

  const [draftVariants, setDraftVariants] = useState<DraftProductVariant[]>(() => {
    if (!editingMaterial || !Array.isArray(editingMaterial.variants)) return [];
    const resolved = resolveStoredProductGstPricing(editingMaterial);
    return editingMaterial.variants.map((v) => ({
      ...v,
      enteredPrice: String(
        resolved.gstInclusive ? v.finalPrice ?? v.saleRate : v.basePrice ?? v.saleRate
      ),
      previewUrl: v.photoUrl,
    }));
  });

  const [aiScanning, setAiScanning] = useState(false);
  const [aiScanSource, setAiScanSource] = useState<'photos' | 'link' | null>(null);
  const [aiScanResult, setAiScanResult] = useState<AiScannedProductResult | null>(null);
  const [aiError, setAiError] = useState('');
  const [aiVerifiedConfirm, setAiVerifiedConfirm] = useState(true);

  const [barcodeLookingUp, setBarcodeLookingUp] = useState(false);
  const [barcodeLookupResult, setBarcodeLookupResult] =
    useState<BarcodeCatalogLookupResult | null>(null);
  const [barcodeLookupError, setBarcodeLookupError] = useState('');
  const [barcodeAutofilled, setBarcodeAutofilled] = useState(false);
  const [duplicateShopMatch, setDuplicateShopMatch] = useState<{
    item: MaterialItem;
    reason: 'barcode' | 'sku' | 'both';
    externalCount: number;
  } | null>(null);
  const [linkTargetProductId, setLinkTargetProductId] = useState('');
  const [linkingExisting, setLinkingExisting] = useState(false);
  const [linkSuccessMsg, setLinkSuccessMsg] = useState('');

  const [studioShots, setStudioShots] = useState<GeneratedStudioShot[]>([]);
  const [studioRunning, setStudioRunning] = useState(false);
  const [studioProgress, setStudioProgress] = useState<{
    done: number;
    total: number;
    label: string;
  } | null>(null);
  const [failedBgPhotos, setFailedBgPhotos] = useState<
    Array<{
      photoId: string;
      index: number;
      file: File;
      previewUrl: string;
      message: string;
    }>
  >([]);
  const [retryingBgPhotoId, setRetryingBgPhotoId] = useState<string | null>(null);
  const [coverShotId, setCoverShotId] = useState<string | null>(null);
  const [selectedCompareShotId, setSelectedCompareShotId] = useState<string | null>(null);
  const [reEnhancingShotId, setReEnhancingShotId] = useState<string | null>(null);

  const [serviceCapabilities, setServiceCapabilities] = useState<AiUploadServiceStatus | null>(
    null
  );
  const [showCostInfo, setShowCostInfo] = useState(false);

  const [saving, setSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedSummary, setSavedSummary] = useState<{
    name: string;
    priceLabel: string;
    photoCount: number;
  } | null>(null);

  const objectUrlsRef = useRef<string[]>([]);
  const studioObjectUrlsRef = useRef<string[]>([]);
  const saleRateInputRef = useRef<HTMLInputElement | null>(null);
  const manualGstSelectedRef = useRef<boolean>(Boolean(editingMaterial));
  const savingRef = useRef(false);
  const materialDraftKey = `mat_form:${shopId}:${editingMaterial?.id || 'new'}`;
  const materialIdScope = `mat_id:${shopId}`;
  const draftMaterialIdRef = useRef<string>(
    editingMaterial?.id ||
      getOrCreateStableDraftId(materialIdScope, () => generateUniqueDocId('mat'))
  );

  useEffect(() => {
    draftMaterialIdRef.current =
      editingMaterial?.id ||
      getOrCreateStableDraftId(materialIdScope, () => generateUniqueDocId('mat'));
  }, [editingMaterial?.id, materialIdScope]);

  // Restore saved unsent draft on mount for new products so transient network reloads never wipe data
  const restoredMatDraftRef = useRef(false);
  useEffect(() => {
    if (editingMaterial || restoredMatDraftRef.current) return;
    restoredMatDraftRef.current = true;
    const saved = loadFormDraft<{
      draftId?: string;
      type?: string;
      subcategory?: string;
      company?: string;
      model?: string;
      itemName?: string;
      barcode?: string;
      sku?: string;
      barcodeFormat?: string;
      mrp?: string;
      color?: string;
      materialText?: string;
      sizeText?: string;
      weightText?: string;
      variant?: string;
      quantityLabel?: string;
      packagingDetails?: string;
      additionalInfo?: string;
      productSourceUrl?: string;
      unit?: string;
      purchaseRate?: string;
      saleRate?: string;
      stock?: string;
      gstPercent?: string;
      gstInclusive?: boolean;
      gstClassification?: string;
      hsnCode?: string;
      description?: string;
    }>(materialDraftKey);
    if (!saved) return;
    if (saved.draftId) draftMaterialIdRef.current = saved.draftId;
    if (saved.type) setType(saved.type);
    if (saved.subcategory) setSubcategory(saved.subcategory);
    if (saved.company) setCompany(saved.company);
    if (saved.model) setModel(saved.model);
    if (saved.itemName) setItemName(saved.itemName);
    if (saved.barcode) setBarcode(saved.barcode);
    if (saved.sku) setSku(saved.sku);
    if (saved.barcodeFormat) setBarcodeFormat(saved.barcodeFormat);
    if (saved.mrp) setMrp(saved.mrp);
    if (saved.color) setColor(saved.color);
    if (saved.materialText) setMaterialText(saved.materialText);
    if (saved.sizeText) setSizeText(saved.sizeText);
    if (saved.weightText) setWeightText(saved.weightText);
    if (saved.variant) setVariant(saved.variant);
    if (saved.quantityLabel) setQuantityLabel(saved.quantityLabel);
    if (saved.packagingDetails) setPackagingDetails(saved.packagingDetails);
    if (saved.additionalInfo) setAdditionalInfo(saved.additionalInfo);
    if (saved.productSourceUrl) setProductSourceUrl(saved.productSourceUrl);
    if (saved.unit) setUnit(saved.unit);
    if (saved.purchaseRate) setPurchaseRate(saved.purchaseRate);
    if (saved.saleRate) setSaleRate(saved.saleRate);
    if (saved.stock) setStock(saved.stock);
    if (saved.gstPercent) setGstPercent(saved.gstPercent);
    if (typeof saved.gstInclusive === 'boolean') setGstInclusive(saved.gstInclusive);
    if (saved.gstClassification) setGstClassification(saved.gstClassification);
    if (saved.hsnCode) setHsnCode(saved.hsnCode);
    if (saved.description) setDescription(saved.description);
  }, [editingMaterial, materialDraftKey]);

  useEffect(() => {
    if (editingMaterial) return;
    if (!itemName && !company && !saleRate && !barcode && !description) return;
    saveFormDraft(materialDraftKey, {
      draftId: draftMaterialIdRef.current,
      type,
      subcategory,
      company,
      model,
      itemName,
      barcode,
      sku,
      barcodeFormat,
      mrp,
      color,
      materialText,
      sizeText,
      weightText,
      variant,
      quantityLabel,
      packagingDetails,
      additionalInfo,
      productSourceUrl,
      unit,
      purchaseRate,
      saleRate,
      stock,
      gstPercent,
      gstInclusive,
      gstClassification,
      hsnCode,
      description,
    });
  }, [
    editingMaterial,
    materialDraftKey,
    type,
    subcategory,
    company,
    model,
    itemName,
    barcode,
    sku,
    barcodeFormat,
    mrp,
    color,
    materialText,
    sizeText,
    weightText,
    variant,
    quantityLabel,
    packagingDetails,
    additionalInfo,
    productSourceUrl,
    unit,
    purchaseRate,
    saleRate,
    stock,
    gstPercent,
    gstInclusive,
    gstClassification,
    hsnCode,
    description,
  ]);

  const revokeStudioObjectUrls = () => {
    for (const url of studioObjectUrlsRef.current) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore cleanup failures
      }
    }
    studioObjectUrlsRef.current = [];
  };

  const revokeObjectUrls = () => {
    for (const url of objectUrlsRef.current) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore cleanup failures
      }
    }
    objectUrlsRef.current = [];
    revokeStudioObjectUrls();
  };

  useEffect(() => {
    let active = true;
    void fetchAiUploadCapabilities().then((caps) => {
      if (active && caps) setServiceCapabilities(caps);
    });
    return () => {
      active = false;
      revokeObjectUrls();
    };
  }, []);

  useEffect(() => {
    if (shopType && !selectedShopCat) {
      setSelectedShopCat(shopType);
    }
  }, [shopType, selectedShopCat]);

  const categoryProfile = useMemo(
    () => resolveUniversalCategoryProfile(type || selectedShopCat || shopType),
    [type, selectedShopCat, shopType]
  );

  const mergedCategories = useMemo(() => {
    const list = new Set<string>();
    UNIVERSAL_PRODUCT_CATEGORIES.forEach((c) => list.add(c));
    (formConfig.productTypeOptions || []).forEach((c) => {
      if (c.trim()) list.add(c.trim());
    });
    if (type.trim()) list.add(type.trim());
    return Array.from(list);
  }, [formConfig.productTypeOptions, type]);

  const mergedUnits = useMemo(() => {
    const list = new Set<string>();
    categoryProfile.recommendedUnits.forEach((u) => {
      if (u.trim()) list.add(u.trim());
    });
    formConfig.unitOptions.forEach((u) => {
      if (u.trim()) list.add(u.trim());
    });
    UNIVERSAL_UNITS.forEach((u) => list.add(u));
    if (unit.trim()) list.add(unit.trim());
    return Array.from(list);
  }, [categoryProfile.recommendedUnits, formConfig.unitOptions, unit]);

  // Pre-fill form when editing an existing product
  useEffect(() => {
    if (editingMaterial) {
      const resolved = resolveStoredProductGstPricing(editingMaterial);
      const nextType = editingMaterial.type || formConfig.defaultProductType || '';
      setType(nextType);
      setSubcategory(editingMaterial.subcategory || '');
      setCompany(editingMaterial.brand || editingMaterial.company || '');
      setModel(editingMaterial.model || '');
      setItemName(editingMaterial.name || '');
      setBarcode(editingMaterial.barcode || '');
      setSku(editingMaterial.sku || '');
      setBarcodeFormat(editingMaterial.barcodeFormat || '');
      setMrp(
        editingMaterial.mrp && editingMaterial.mrp > 0 ? String(editingMaterial.mrp) : ''
      );
      setColor(editingMaterial.color || '');
      setMaterialText(editingMaterial.material || '');
      setSizeText(editingMaterial.size || '');
      setWeightText(editingMaterial.weight || '');
      setVariant(editingMaterial.variant || '');
      setQuantityLabel(editingMaterial.quantityLabel || '');
      setPackagingDetails(editingMaterial.packagingDetails || '');
      setAdditionalInfo(editingMaterial.additionalInfo || '');
      setProductSourceUrl(editingMaterial.productSourceUrl || '');
      setUnit(editingMaterial.unit || formConfig.defaultUnit || 'Piece');
      setPurchaseRate(
        editingMaterial.purchaseRate > 0 ? String(editingMaterial.purchaseRate) : ''
      );
      setSaleRate(
        String(resolved.gstInclusive ? resolved.finalPrice : resolved.basePrice)
      );
      setStock(String(editingMaterial.stock));
      setGstPercent(String(resolved.gstPercent));
      setGstInclusive(resolved.gstInclusive);
      setGstClassification(editingMaterial.gstClassification || '');
      setHsnCode(editingMaterial.hsnCode || '');
      setDescription(editingMaterial.description || '');
      setFeatures(editingMaterial.features || []);
      setSpecifications(
        buildEmptySpecsForCategory(nextType, editingMaterial.specifications || [])
      );
      setDeliveryAvailable(editingMaterial.deliveryAvailable !== false);
      setFieldsRequiringConfirmation(editingMaterial.fieldsRequiringConfirmation || []);
      revokeObjectUrls();
      setDraftVariants(
        Array.isArray(editingMaterial.variants)
          ? editingMaterial.variants.map((v) => ({
              ...v,
              enteredPrice: String(
                resolved.gstInclusive ? v.finalPrice ?? v.saleRate : v.basePrice ?? v.saleRate
              ),
              previewUrl: v.photoUrl,
            }))
          : []
      );
      setPhotos(
        getProductGalleryUrls(editingMaterial).map((url, idx) => ({
          id: `edit-${editingMaterial.id}-${idx}`,
          previewUrl: url,
          existingUrl: url,
        }))
      );
      setStudioShots([]);
      setFailedBgPhotos([]);
      setCoverShotId(null);
      setSelectedCompareShotId(null);
      setActivePhotoIndex(0);
      setAiScanResult(null);
      setAiScanSource(null);
      setBarcodeAutofilled(false);
      setBarcodeLookupResult(null);
      setBarcodeLookupError('');
      setDuplicateShopMatch(null);
      setLinkSuccessMsg('');
      setAiVerifiedConfirm(true);
      setAiError('');
      setErrorMsg('');
      setSavedSummary(null);
      manualGstSelectedRef.current = true;
    } else if (!aiScanResult && !barcodeAutofilled) {
      setType((prev) => prev || formConfig.defaultProductType || '');
      setUnit((prev) => prev || formConfig.defaultUnit || 'Piece');
      setStock((prev) => prev || formConfig.defaultStock || '25');
      setGstPercent((prev) => prev || formConfig.defaultGst || '0');
      manualGstSelectedRef.current = false;
    }
    setErrorMsg('');
  }, [editingMaterial, formConfig]);

  // Keep category spec rows aligned when user switches product Category
  const handleCategoryChange = (nextCategory: string) => {
    setType(nextCategory);
    setSpecifications((prev) => buildEmptySpecsForCategory(nextCategory, prev));
    const prof = resolveUniversalCategoryProfile(nextCategory);
    if (!unit.trim() || unit === formConfig.defaultUnit) {
      setUnit(prof.defaultUnit);
    }
  };

  const handleSelectUniversalShopCategory = (catDisplayValue: string) => {
    setSelectedShopCat(catDisplayValue);
    const nextConfig = getProductFormConfig(catDisplayValue, language);
    handleCategoryChange(nextConfig.defaultProductType || catDisplayValue);
    setUnit(nextConfig.defaultUnit || 'Piece');
    if (!manualGstSelectedRef.current && nextConfig.defaultGst) {
      setGstPercent(nextConfig.defaultGst);
    }
  };

  // Auto-suggest GST rate & HSN for new products while seller has not manually overridden GST
  useEffect(() => {
    if (editingMaterial || manualGstSelectedRef.current) return;
    if (!itemName.trim() && !type.trim() && !company.trim()) return;
    const suggestion = suggestGstClassification({
      name: itemName,
      category: type,
      brand: company,
      price: Number(saleRate) || 0,
    });
    if (suggestion) {
      setGstPercent(String(suggestion.gstPercent));
      setGstClassification(suggestion.label.slice(0, 100));
      setHsnCode(suggestion.hsnCode.slice(0, 16));
    }
  }, [editingMaterial, itemName, type, company, saleRate]);

  const applyAiScanResultToForm = (
    result: AiScannedProductResult,
    preserveExistingEdits = false
  ) => {
    setAiScanResult(result);
    setFieldsRequiringConfirmation(result.fieldsRequiringConfirmation);
    // Retailer must ALWAYS review & verify AI-filled info before publishing
    setAiVerifiedConfirm(false);

    const suggested = result.identified
      ? suggestGstClassification({
          name: result.productName,
          category: result.category,
          brand: result.brand,
        })
      : null;

    if (result.identified) {
      // Pre-fill ONLY verified info from AI; NEVER invent unknown details, Selling Price, or Stock
      if (result.productName && (!preserveExistingEdits || !itemName.trim())) {
        setItemName(result.productName);
      }
      if (result.category && (!preserveExistingEdits || !type.trim())) {
        setType(result.category);
      }
      if (result.subcategory && (!preserveExistingEdits || !subcategory.trim())) {
        setSubcategory(result.subcategory);
      }
      if (result.brand && (!preserveExistingEdits || !company.trim())) {
        setCompany(result.brand);
      }
      if (result.model && (!preserveExistingEdits || !model.trim())) {
        setModel(result.model);
      }
      if (result.colour && (!preserveExistingEdits || !color.trim())) {
        setColor(result.colour);
      }
      if (result.material && (!preserveExistingEdits || !materialText.trim())) {
        setMaterialText(result.material);
      }
      if (result.sizeOrVariant && (!preserveExistingEdits || !sizeText.trim())) {
        setSizeText(result.sizeOrVariant);
      }
      if (result.weight && (!preserveExistingEdits || !weightText.trim())) {
        setWeightText(result.weight);
      }
      const nextVariant = [result.colour, result.sizeOrVariant || result.productType]
        .filter(Boolean)
        .join(' · ');
      if (nextVariant && (!preserveExistingEdits || !variant.trim())) {
        setVariant(nextVariant.slice(0, 120));
      }
      if (result.quantity && (!preserveExistingEdits || !quantityLabel.trim())) {
        setQuantityLabel(result.quantity);
      }
      if (result.unit && (!preserveExistingEdits || !unit.trim())) {
        setUnit(result.unit);
      }
      if (result.packagingDetails && (!preserveExistingEdits || !packagingDetails.trim())) {
        setPackagingDetails(result.packagingDetails);
      }
      if (result.additionalInfo && (!preserveExistingEdits || !additionalInfo.trim())) {
        setAdditionalInfo(result.additionalInfo);
      }
      if (result.description && (!preserveExistingEdits || !description.trim())) {
        setDescription(result.description);
      }
      if (result.features.length > 0 && (!preserveExistingEdits || features.length === 0)) {
        setFeatures(result.features);
      }

      const targetCat = result.category || type;
      if (!preserveExistingEdits) {
        setSpecifications(buildEmptySpecsForCategory(targetCat, result.specifications));
      } else {
        setSpecifications((prev) => {
          const filledPrev = prev.filter((s) => s.label.trim() && s.value.trim());
          const merged = new Map<string, ProductSpecification>();
          for (const s of result.specifications) {
            merged.set(s.label.trim().toLowerCase(), s);
          }
          for (const s of filledPrev) {
            merged.set(s.label.trim().toLowerCase(), s);
          }
          return buildEmptySpecsForCategory(targetCat, Array.from(merged.values()));
        });
      }

      if (!manualGstSelectedRef.current) {
        if (suggested) {
          setGstPercent(String(suggested.gstPercent));
          setGstClassification(suggested.label.slice(0, 100));
          setHsnCode((result.hsnCode || suggested.hsnCode).slice(0, 16));
        } else {
          if (result.hsnCode) {
            setHsnCode(result.hsnCode.slice(0, 16));
          }
          if (result.gstPercent) {
            setGstPercent(result.gstPercent);
          }
          if (result.gstTaxStatus && result.gstTaxStatus !== 'taxable') {
            setGstPercent('0');
            setGstClassification(`${result.gstTaxStatus.toUpperCase()} · Verified AI GST Scan`);
          }
        }
      }
    }
  };

  const getValidHttpProductUrl = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString().slice(0, 500);
      }
    } catch {
      return '';
    }
    return '';
  };

  const runCombinedAiScan = async (
    targetPhotos: DraftProductPhoto[],
    explicitUrl?: string,
    options?: { preserveExistingEdits?: boolean }
  ) => {
    const filesToAnalyze = targetPhotos
      .map((p) => p.file)
      .filter((f): f is File => Boolean(f));
    const rawLink = (explicitUrl !== undefined ? explicitUrl : productSourceUrl).trim();
    const safeUrl = rawLink ? getValidHttpProductUrl(rawLink) : '';

    if (rawLink && !safeUrl) {
      setAiError(
        isHi
          ? 'कृपया https:// या http:// से शुरू होने वाला मान्य कंपनी / प्रोडक्ट लिंक दर्ज करें।'
          : 'Please enter a valid Company Website / Product Link starting with https:// or http://.'
      );
      return;
    }

    if (filesToAnalyze.length === 0 && !safeUrl) {
      setAiError(
        isHi
          ? 'AI विश्लेषण के लिए कम से कम १ फ़ोटो अपलोड करें या प्रोडक्ट लिंक दर्ज करें।'
          : 'Please upload at least 1 product photo or enter a Company Website / Product Link.'
      );
      return;
    }

    setAiScanning(true);
    setAiScanSource(safeUrl && filesToAnalyze.length === 0 ? 'link' : 'photos');
    setAiError('');
    if (!options?.preserveExistingEdits) {
      setAiScanResult(null);
    }
    setAiVerifiedConfirm(false);

    try {
      const result =
        safeUrl && (explicitUrl !== undefined || filesToAnalyze.length === 0)
          ? await analyzeProductLinkWithAi(safeUrl, {
              files: filesToAnalyze,
              shopCategoryHint: shopType,
              selectedCategory: type,
            })
          : await scanProductPhotosWithAi(filesToAnalyze, {
              shopCategoryHint: shopType,
              selectedCategory: type,
              productUrl: safeUrl || undefined,
            });
      applyAiScanResultToForm(result, Boolean(options?.preserveExistingEdits));
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : isHi
            ? 'AI विश्लेषण विफल रहा। नीचे उत्पाद की जानकारी हाथ से भरें।'
            : 'AI auto-fill failed. You can fill in the product details manually below.'
      );
    } finally {
      setAiScanning(false);
    }
  };

  const createDraftPhotosFromFiles = (accepted: File[]): DraftProductPhoto[] =>
    accepted.map((file, idx) => {
      const objUrl = URL.createObjectURL(file);
      objectUrlsRef.current.push(objUrl);
      return {
        id: `photo-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
        previewUrl: objUrl,
        file,
      };
    });

  // Upload Main Front Photo (Slot #1 + multi-select up to 12) without cropping originals, and auto-run AI Scan + AI BG Remover
  const handleFrontPhotoPicked = async (fileList: FileList | File[]) => {
    setErrorMsg('');
    setSavedSummary(null);
    const incoming = Array.from(fileList).filter((f) => f.type.startsWith('image/') || !f.type);
    if (incoming.length === 0) return;

    const frontFile = incoming[0];
    const [frontDraft] = createDraftPhotosFromFiles([frontFile]);

    let nextPhotos: DraftProductPhoto[];
    let createdPhotoIds: Set<string>;
    if (photos.length === 0) {
      const extraAccepted = incoming.slice(1, MAX_PRODUCT_PHOTOS);
      const extraDrafts = createDraftPhotosFromFiles(extraAccepted);
      nextPhotos = [frontDraft, ...extraDrafts];
      createdPhotoIds = new Set(nextPhotos.map((d) => d.id));
    } else {
      // Replace index 0 cleanly while preserving all Additional Product Photos (#2..#12)
      const prevFront = photos[0];
      if (prevFront?.file && prevFront.previewUrl.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(prevFront.previewUrl);
        } catch {
          // Ignore revoke failure
        }
      }
      const remainingSlots = Math.max(0, MAX_PRODUCT_PHOTOS - photos.length);
      const extraDrafts = createDraftPhotosFromFiles(incoming.slice(1, 1 + remainingSlots));
      nextPhotos = [frontDraft, ...photos.slice(1), ...extraDrafts];
      createdPhotoIds = new Set([frontDraft.id, ...extraDrafts.map((d) => d.id)]);
      // Drop stale failed state for replaced slot 0
      setFailedBgPhotos((prev) => prev.filter((f) => f.index !== 0));
    }

    setPhotos(nextPhotos);
    setActivePhotoIndex(0);

    const scanPromise =
      !editingMaterial || !aiScanResult
        ? runCombinedAiScan(nextPhotos)
        : Promise.resolve();
    const bgPromise = runBatchBgRemoval(nextPhotos, aiScanResult, {
      onlyPhotoIds: createdPhotoIds,
      preserveExistingShots: photos.length > 0,
      silentIfEmpty: true,
    });
    await Promise.all([scanPromise, bgPromise]);
  };

  // Upload 2nd Photo or Additional Product Photos (#2-#12) without cropping originals, and auto-run AI BG Remover + Scan
  const handlePhotosPicked = async (fileList: FileList | File[]) => {
    setErrorMsg('');
    setSavedSummary(null);
    const incomingFiles = Array.from(fileList).filter((f) => f.type.startsWith('image/') || !f.type);
    if (incomingFiles.length === 0) return;

    const remainingSlots = MAX_PRODUCT_PHOTOS - photos.length;
    if (remainingSlots <= 0) {
      setErrorMsg(
        isHi
          ? `अधिकतम ${MAX_PRODUCT_PHOTOS} फ़ोटो ही जोड़ी जा सकती हैं।`
          : `Maximum ${MAX_PRODUCT_PHOTOS} photos allowed per product.`
      );
      return;
    }

    const accepted = incomingFiles.slice(0, remainingSlots);
    const addedDrafts = createDraftPhotosFromFiles(accepted);
    const nextPhotos = [...photos, ...addedDrafts];
    const addedIds = new Set(addedDrafts.map((d) => d.id));
    setPhotos(nextPhotos);
    if (photos.length === 0) {
      setActivePhotoIndex(0);
    } else {
      setActivePhotoIndex(photos.length);
    }

    const scanPromise = !editingMaterial
      ? runCombinedAiScan(nextPhotos, undefined, {
          preserveExistingEdits: Boolean(aiScanResult),
        })
      : !aiScanResult
        ? runCombinedAiScan(nextPhotos, undefined, { preserveExistingEdits: true })
        : Promise.resolve();

    const bgPromise = runBatchBgRemoval(nextPhotos, aiScanResult, {
      onlyPhotoIds: addedIds,
      preserveExistingShots: photos.length > 0,
      silentIfEmpty: true,
    });
    await Promise.all([scanPromise, bgPromise]);
  };

  const handleRemovePhotoAt = (index: number) => {
    const removedPhoto = photos[index];
    setPhotos((prev) => {
      const target = prev[index];
      if (target?.file && target.previewUrl.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(target.previewUrl);
        } catch {
          // Ignore revoke failures
        }
      }
      const next = prev.filter((_, i) => i !== index);
      if (activePhotoIndex >= next.length) {
        setActivePhotoIndex(Math.max(0, next.length - 1));
      }
      return next;
    });
    setStudioShots((prev) =>
      prev
        .filter((s) => s.batchIndex !== index)
        .map((s) =>
          typeof s.batchIndex === 'number' && s.batchIndex > index
            ? { ...s, batchIndex: s.batchIndex - 1 }
            : s
        )
    );
    if (removedPhoto) {
      setFailedBgPhotos((prev) =>
        prev
          .filter((f) => f.photoId !== removedPhoto.id && f.index !== index)
          .map((f) => (f.index > index ? { ...f, index: f.index - 1 } : f))
      );
    }
  };

  const handleMakeCoverPhoto = (index: number) => {
    if (index <= 0 || index >= photos.length) return;
    setPhotos((prev) => {
      const copy = [...prev];
      const [chosen] = copy.splice(index, 1);
      return [chosen, ...copy];
    });
    setStudioShots((prev) => {
      const remapped = prev.map((s) => {
        if (typeof s.batchIndex !== 'number') return s;
        if (s.batchIndex === index) return { ...s, batchIndex: 0 };
        if (s.batchIndex < index) return { ...s, batchIndex: s.batchIndex + 1 };
        return s;
      });
      const newCover = remapped.find((s) => s.batchIndex === 0);
      if (newCover) {
        setCoverShotId(newCover.id);
        setSelectedCompareShotId(newCover.id);
      }
      return remapped;
    });
    setFailedBgPhotos((prev) =>
      prev.map((f) => {
        if (f.index === index) return { ...f, index: 0 };
        if (f.index < index) return { ...f, index: f.index + 1 };
        return f;
      })
    );
    setActivePhotoIndex(0);
  };

  const runDuplicateCheck = async (nextBarcode: string, nextSku: string) => {
    try {
      const dup = await detectDuplicateBarcodeOrSku({
        barcode: nextBarcode,
        sku: nextSku,
        shopId,
        existingMaterials,
        currentProductId: editingMaterial?.id,
      });
      if (dup.hasShopDuplicate && dup.shopDuplicateItem && dup.shopDuplicateReason) {
        setDuplicateShopMatch({
          item: dup.shopDuplicateItem,
          reason: dup.shopDuplicateReason,
          externalCount: dup.externalLinks.filter((l) => l.shopId !== shopId).length,
        });
      } else {
        setDuplicateShopMatch(null);
      }
    } catch {
      setDuplicateShopMatch(null);
    }
  };

  const handleGenerateCustomSku = () => {
    const existingSet = new Set<string>();
    for (const m of existingMaterials) {
      if (m.barcode) existingSet.add(normalizeBarcodeOrSku(m.barcode));
      if (m.sku) existingSet.add(normalizeBarcodeOrSku(m.sku));
    }
    const generatedSku = generateCustomSkuCode({
      shopName,
      category: type || selectedShopCat || shopType,
      productName: itemName,
      existingBarcodesAndSkus: existingSet,
    });
    setSku(generatedSku);
    if (!barcode.trim()) {
      setBarcode(generatedSku);
      setBarcodeFormat('Code-128');
    }
    void runDuplicateCheck(barcode.trim() || generatedSku, generatedSku);
  };

  const handleLinkScannedBarcodeToExisting = async () => {
    const targetMat = existingMaterials.find((m) => m.id === linkTargetProductId);
    if (!targetMat) return;
    const cleanBc = barcode.trim();
    const cleanSkuVal = sku.trim();
    if (!cleanBc && !cleanSkuVal) return;

    setLinkingExisting(true);
    setLinkSuccessMsg('');
    try {
      await linkBarcodeToExistingFirebaseProduct({
        shopId,
        material: targetMat,
        barcode: cleanBc || targetMat.barcode,
        sku: cleanSkuVal || targetMat.sku,
        barcodeFormat: barcodeFormat || targetMat.barcodeFormat,
        shopName,
      });
      setLinkSuccessMsg(
        isHi
          ? `बारकोड "${cleanBc || cleanSkuVal}" सफलतापूर्वक "${targetMat.name}" (Firebase) से लिंक हो गया।`
          : `Linked "${cleanBc || cleanSkuVal}" to "${targetMat.name}" in Firebase.`
      );
      void runDuplicateCheck(cleanBc, cleanSkuVal);
    } catch (err) {
      setBarcodeLookupError(
        err instanceof Error
          ? err.message
          : isHi
            ? 'प्रोडक्ट से बारकोड लिंक नहीं हो सका।'
            : 'Could not link barcode to existing product.'
      );
    } finally {
      setLinkingExisting(false);
    }
  };

  const handleLookupBarcode = async (
    rawCode: string,
    detectedFormat?: UniversalBarcodeFormat
  ) => {
    const validation = validateAndClassifyUniversalBarcode(rawCode, {
      declaredSymbology: detectedFormat,
    });
    if (!validation.supported || !validation.valid) {
      setBarcodeLookupError(
        isHi
          ? validation.errorHi || 'अमान्य या असमर्थित बारकोड फ़ॉर्मेट।'
          : validation.errorEn || 'Invalid or unsupported barcode symbology.'
      );
      return;
    }

    const cleanCode = validation.code.slice(0, 64);
    const fmtLabel = validation.format || detectedFormat || '';
    if (cleanCode.length < 3) return;
    setBarcode(cleanCode);
    if (fmtLabel) setBarcodeFormat(fmtLabel);
    if (validation.payload.sku && !sku.trim()) {
      setSku(validation.payload.sku);
    }
    setBarcodeLookingUp(true);
    setBarcodeLookupError('');
    setBarcodeLookupResult(null);
    setLinkSuccessMsg('');

    try {
      await runDuplicateCheck(cleanCode, sku.trim());

      // 1. Search shop's own saved catalog first (instant & free)
      const normCode = normalizeBarcodeOrSku(cleanCode);
      const localMatch = existingMaterials.find(
        (m) =>
          (m.barcode && normalizeBarcodeOrSku(m.barcode) === normCode) ||
          (m.sku && normalizeBarcodeOrSku(m.sku) === normCode) ||
          (m.model && normalizeBarcodeOrSku(m.model) === normCode)
      );

      if (localMatch) {
        setItemName(localMatch.name || '');
        setCompany(localMatch.brand || localMatch.company || '');
        if (localMatch.type) handleCategoryChange(localMatch.type);
        setSubcategory(localMatch.subcategory || '');
        setModel(localMatch.model || '');
        if (localMatch.sku) setSku(localMatch.sku);
        if (localMatch.barcodeFormat) setBarcodeFormat(localMatch.barcodeFormat);
        setColor(localMatch.color || '');
        setMaterialText(localMatch.material || '');
        setSizeText(localMatch.size || '');
        setWeightText(localMatch.weight || '');
        setQuantityLabel(localMatch.quantityLabel || '');
        if (localMatch.unit) setUnit(localMatch.unit);
        setPackagingDetails(localMatch.packagingDetails || '');
        setAdditionalInfo(localMatch.additionalInfo || '');
        setDescription(localMatch.description || '');
        setFeatures(localMatch.features || []);
        if (localMatch.mrp && localMatch.mrp > 0) setMrp(String(localMatch.mrp));
        if (localMatch.hsnCode) setHsnCode(localMatch.hsnCode);
        if (Array.isArray(localMatch.specifications)) {
          setSpecifications(
            buildEmptySpecsForCategory(localMatch.type || type, localMatch.specifications)
          );
        }
        setBarcodeAutofilled(true);
        setAiVerifiedConfirm(false);
        setBarcodeLookupResult({
          found: true,
          barcode: cleanCode,
          format: fmtLabel || localMatch.barcodeFormat || 'Shop Catalog Match',
          source: 'shop-catalog',
          message: isHi
            ? 'आपकी दुकान के पुराने कैटलॉग से जानकारी भर दी गई है — कृपया जाँचकर सत्यापित करें।'
            : 'Matched in your shop catalog and pre-filled — please review and verify.',
          product: {
            barcode: cleanCode,
            format: fmtLabel || localMatch.barcodeFormat || 'Shop Catalog',
            productName: localMatch.name,
            brand: localMatch.brand || localMatch.company || '',
            category: localMatch.type,
            subcategory: localMatch.subcategory || '',
            model: localMatch.model || '',
            colour: localMatch.color || '',
            material: localMatch.material || '',
            sizeOrVariant: localMatch.size || '',
            weight: localMatch.weight || '',
            quantity: localMatch.quantityLabel || '',
            unit: localMatch.unit,
            packagingDetails: localMatch.packagingDetails || '',
            additionalInfo: localMatch.additionalInfo || '',
            description: localMatch.description || '',
            features: localMatch.features || [],
            imageUrl: localMatch.photoUrl,
          },
        });
        return;
      }

      // 2. Query server free public + Firebase barcode catalog
      const res = await lookupBarcodeCatalog(
        cleanCode,
        selectedShopCat || shopType,
        fmtLabel || undefined
      );
      setBarcodeLookupResult(res);

      if (res.found && res.product) {
        const p = res.product;
        if (p.productName) setItemName(p.productName);
        if (p.brand) setCompany(p.brand);
        if (p.category) handleCategoryChange(p.category);
        if (p.subcategory) setSubcategory(p.subcategory);
        if (p.model) setModel(p.model);
        if (p.colour) setColor(p.colour);
        if (p.material) setMaterialText(p.material);
        if (p.sizeOrVariant) setSizeText(p.sizeOrVariant);
        if (p.weight) setWeightText(p.weight);
        if (p.quantity) setQuantityLabel(p.quantity);
        if (p.unit) setUnit(p.unit);
        if (p.packagingDetails) setPackagingDetails(p.packagingDetails);
        if (p.additionalInfo) setAdditionalInfo(p.additionalInfo);
        if (p.description) setDescription(p.description);
        if (p.features && p.features.length > 0) setFeatures(p.features);
        setBarcodeAutofilled(true);
        setAiVerifiedConfirm(false);
      }
    } catch (err) {
      setBarcodeLookupError(
        err instanceof Error
          ? err.message
          : isHi
            ? 'बारकोड खोजने में समस्या आई। आप PHOTO या MANUAL से जानकारी भर सकते हैं।'
            : 'Barcode lookup failed. You can switch to Photo + AI Auto Fill or Manual Entry.'
      );
    } finally {
      setBarcodeLookingUp(false);
    }
  };

  const runBatchBgRemoval = async (
    targetPhotos: DraftProductPhoto[] = photos,
    scanOverride?: AiScannedProductResult | null,
    options?: {
      onlyPhotoIds?: Set<string>;
      preserveExistingShots?: boolean;
      silentIfEmpty?: boolean;
    }
  ) => {
    const fileEntries = targetPhotos
      .map((p, idx) => ({ p, idx }))
      .filter(
        (entry): entry is { p: DraftProductPhoto & { file: File }; idx: number } =>
          Boolean(entry.p.file) &&
          (!options?.onlyPhotoIds || options.onlyPhotoIds.has(entry.p.id))
      );

    if (fileEntries.length === 0) {
      if (!options?.silentIfEmpty) {
        setAiError(
          isHi
            ? 'बैकग्राउंड हटाने के लिए कम से कम १ नई फ़ोटो अपलोड करें।'
            : 'Please upload at least 1 product photo file to remove background.'
        );
      }
      return;
    }

    setStudioRunning(true);
    setStudioProgress({
      done: 0,
      total: fileEntries.length,
      label: isHi ? 'बैकग्राउंड साफ़ कर #FFFFFF पर सेट हो रहा है...' : 'Removing background & placing on #FFFFFF studio...',
    });

    const itemErrors = new Map<number, string>();
    try {
      const scanInfo = scanOverride ?? aiScanResult;
      const results = await batchEnhanceProductPhotos({
        files: fileEntries.map((e) => e.p.file),
        category: type || selectedShopCat || shopType,
        lighting: scanInfo?.lightingDiagnosis,
        primarySubjectBounds: scanInfo?.subjectBounds,
        includeAllCutouts: true,
        concurrency: 2,
        onItemComplete: (item) => {
          if (item.error) {
            itemErrors.set(item.index, item.error);
          }
          setStudioProgress({
            done: item.completedCount,
            total: item.total,
            label: item.fileName,
          });
        },
      });

      if (!options?.preserveExistingShots) {
        revokeStudioObjectUrls();
      }

      const newlyBuiltByBatchIndex = new Map<number, GeneratedStudioShot>();
      const newlyFailed: Array<{
        photoId: string;
        index: number;
        file: File;
        previewUrl: string;
        message: string;
      }> = [];

      results.forEach((res, offset) => {
        const entry = fileEntries[offset];
        if (!entry) return;
        if (!res) {
          newlyFailed.push({
            photoId: entry.p.id,
            index: entry.idx,
            file: entry.p.file,
            previewUrl: entry.p.previewUrl,
            message:
              itemErrors.get(offset) ||
              (isHi
                ? 'इस फ़ोटो का बैकग्राउंड प्रोसेस नहीं हो पाया — मूल फ़ोटो सुरक्षित है।'
                : 'Background processing timed out or failed — original photo kept safely.'),
          });
          return;
        }
        studioObjectUrlsRef.current.push(res.previewUrl);
        if (res.cutoutPreviewUrl) {
          studioObjectUrlsRef.current.push(res.cutoutPreviewUrl);
        }
        newlyBuiltByBatchIndex.set(
          entry.idx,
          buildSingleBatchStudioShot({
            index: entry.idx,
            originalFile: entry.p.file,
            originalPreviewUrl: entry.p.previewUrl,
            enhanced: res,
          })
        );
      });

      const processedIndices = new Set(fileEntries.map((e) => e.idx));
      setFailedBgPhotos((prev) => {
        const kept = options?.preserveExistingShots
          ? prev.filter((f) => !processedIndices.has(f.index))
          : [];
        return [...kept, ...newlyFailed].sort((a, b) => a.index - b.index);
      });

      setStudioShots((prev) => {
        const base = options?.preserveExistingShots
          ? prev.filter((s) => typeof s.batchIndex !== 'number' || !processedIndices.has(s.batchIndex))
          : [];
        const merged = [...base, ...Array.from(newlyBuiltByBatchIndex.values())].sort(
          (a, b) => (a.batchIndex ?? 99) - (b.batchIndex ?? 99)
        );
        if (merged[0] && (!coverShotId || !merged.some((m) => m.id === coverShotId))) {
          setCoverShotId(merged[0].id);
          setSelectedCompareShotId(merged[0].id);
        }
        return merged;
      });
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : isHi
            ? 'बैकग्राउंड रिमूवल में समस्या आई। मूल फ़ोटो सुरक्षित हैं।'
            : 'Background removal encountered an error. Original photos are preserved.'
      );
    } finally {
      setStudioRunning(false);
    }
  };

  const handleRetryFailedBgPhoto = async (photoId: string) => {
    const failed = failedBgPhotos.find((f) => f.photoId === photoId);
    const matchingPhoto = photos.find((p) => p.id === photoId);
    const liveIdx = photos.findIndex((p) => p.id === photoId);
    const targetFile = matchingPhoto?.file || failed?.file;
    const targetPreview = matchingPhoto?.previewUrl || failed?.previewUrl || '';
    const idx = liveIdx >= 0 ? liveIdx : failed?.index ?? 0;
    if (!targetFile) return;

    setRetryingBgPhotoId(photoId);
    try {
      const res = await removeBackgroundAndEnhanceViaServer(targetFile, {
        category: type || selectedShopCat || shopType,
        lighting: aiScanResult?.lightingDiagnosis,
        includeCutout: true,
        subjectBounds: idx === 0 ? aiScanResult?.subjectBounds : undefined,
      });
      studioObjectUrlsRef.current.push(res.previewUrl);
      if (res.cutoutPreviewUrl) studioObjectUrlsRef.current.push(res.cutoutPreviewUrl);
      const shot = buildSingleBatchStudioShot({
        index: idx,
        originalFile: targetFile,
        originalPreviewUrl: targetPreview,
        enhanced: res,
      });
      setFailedBgPhotos((prev) => prev.filter((f) => f.photoId !== photoId));
      setStudioShots((prev) => {
        const withoutIdx = prev.filter((s) => s.batchIndex !== idx);
        const merged = [...withoutIdx, shot].sort(
          (a, b) => (a.batchIndex ?? 99) - (b.batchIndex ?? 99)
        );
        if (!coverShotId && merged[0]) {
          setCoverShotId(merged[0].id);
          setSelectedCompareShotId(merged[0].id);
        }
        return merged;
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : isHi
            ? 'दोबारा प्रयास विफल रहा।'
            : 'Retry failed.';
      setFailedBgPhotos((prev) =>
        prev.map((f) => (f.photoId === photoId ? { ...f, message: msg } : f))
      );
    } finally {
      setRetryingBgPhotoId(null);
    }
  };

  const handleGenerateCatalogAnglesFromCover = async () => {
    const coverEntry = photos.find((p) => Boolean(p.file));
    if (!coverEntry?.file) return;
    setStudioRunning(true);
    setStudioProgress({
      done: 0,
      total: 6,
      label: isHi ? 'कवर एंगल तैयार हो रहे हैं...' : 'Building studio angles...',
    });
    try {
      const existingPrimaryShot = studioShots.find((s) => s.batchIndex === 0);
      const primaryEnh =
        existingPrimaryShot && existingPrimaryShot.bgRemoved
          ? {
              file: existingPrimaryShot.file,
              previewUrl: existingPrimaryShot.previewUrl,
              cutoutFile: existingPrimaryShot.cutoutFile,
              cutoutPreviewUrl: existingPrimaryShot.cutoutPreviewUrl,
              width: 1200,
              height: 1200,
              originalBytes: existingPrimaryShot.originalBytes || coverEntry.file.size,
              enhancedBytes: existingPrimaryShot.enhancedBytes || existingPrimaryShot.file.size,
              providerUsed: existingPrimaryShot.providerUsed || 'neural-local-sharp',
              bgRemoved: Boolean(existingPrimaryShot.bgRemoved),
              foregroundCoverage: 0.4,
              processingMs: 0,
            }
          : await removeBackgroundAndEnhanceViaServer(coverEntry.file, {
              category: type || selectedShopCat || shopType,
              lighting: aiScanResult?.lightingDiagnosis,
              subjectBounds: aiScanResult?.subjectBounds,
              includeCutout: true,
            });

      const generated = await generateStudioCatalogShoot({
        primaryFile: coverEntry.file,
        primaryOriginalPreviewUrl: coverEntry.previewUrl,
        primaryEnhanced: primaryEnh,
        extraFiles: photos
          .slice(1)
          .filter((p) => Boolean(p.file))
          .map((p) => ({
            file: p.file as File,
            originalFile: p.file,
            originalPreviewUrl: p.previewUrl,
          })),
        category: type || selectedShopCat || shopType,
        shotPlan: aiScanResult?.recommendedShotPlan,
        subjectBounds: aiScanResult?.subjectBounds,
        detailFocusBounds: aiScanResult?.detailFocusBounds,
        lighting: aiScanResult?.lightingDiagnosis,
        onStepProgress: (done, total, label) => setStudioProgress({ done, total, label }),
      });

      revokeStudioObjectUrls();
      generated.forEach((s) => {
        studioObjectUrlsRef.current.push(s.previewUrl);
        if (s.cutoutPreviewUrl) studioObjectUrlsRef.current.push(s.cutoutPreviewUrl);
      });
      setStudioShots(generated);
      if (generated[0]) {
        setCoverShotId(generated[0].id);
        setSelectedCompareShotId(generated[0].id);
      }
    } finally {
      setStudioRunning(false);
    }
  };

  const handleReEnhanceSingleShot = async (shotId: string) => {
    const targetShot = studioShots.find((s) => s.id === shotId);
    if (!targetShot?.originalFile) return;
    setReEnhancingShotId(shotId);
    try {
      const res = await removeBackgroundAndEnhanceViaServer(targetShot.originalFile, {
        category: type || selectedShopCat || shopType,
        lighting: aiScanResult?.lightingDiagnosis,
        includeCutout: true,
        subjectBounds:
          targetShot.batchIndex === 0 ? aiScanResult?.subjectBounds : undefined,
      });
      studioObjectUrlsRef.current.push(res.previewUrl);
      if (res.cutoutPreviewUrl) studioObjectUrlsRef.current.push(res.cutoutPreviewUrl);
      setStudioShots((prev) =>
        prev.map((s) =>
          s.id === shotId
            ? {
                ...s,
                file: res.file,
                previewUrl: res.previewUrl,
                cutoutFile: res.cutoutFile,
                cutoutPreviewUrl: res.cutoutPreviewUrl,
                bgRemoved: res.bgRemoved,
                enhancedBytes: res.enhancedBytes,
                providerUsed: res.providerUsed,
                bgChoice: res.bgRemoved ? 'white' : 'original',
                useOriginalInstead: !res.bgRemoved,
                subtitle: res.bgRemoved
                  ? `Background removed · #FFFFFF · HD WebP (${Math.max(1, Math.round(res.enhancedBytes / 1024))} KB)`
                  : `HD studio balanced WebP (${Math.max(1, Math.round(res.enhancedBytes / 1024))} KB)`,
              }
            : s
        )
      );
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : isHi
            ? 'बैकग्राउंड हटाने में त्रुटि आई। आप मूल फ़ोटो रख सकते हैं।'
            : 'Background removal failed. Original photo remains safe.'
      );
    } finally {
      setReEnhancingShotId(null);
    }
  };

  const handleToggleApproveShot = (shotId: string) => {
    setStudioShots((prev) =>
      prev.map((s) => (s.id === shotId ? { ...s, approved: !s.approved } : s))
    );
  };

  const handleToggleUseOriginal = (shotId: string) => {
    setStudioShots((prev) =>
      prev.map((s) => {
        if (s.id !== shotId) return s;
        const nextOriginal = !s.useOriginalInstead;
        return {
          ...s,
          useOriginalInstead: nextOriginal,
          bgChoice: nextOriginal ? 'original' : 'white',
        };
      })
    );
  };

  const handleSetBgChoice = (
    shotId: string,
    choice: 'white' | 'transparent' | 'original'
  ) => {
    setStudioShots((prev) =>
      prev.map((s) => {
        if (s.id !== shotId) return s;
        const safeChoice =
          choice === 'transparent' && !s.cutoutPreviewUrl ? 'white' : choice;
        return {
          ...s,
          bgChoice: safeChoice,
          useOriginalInstead: safeChoice === 'original',
        };
      })
    );
  };

  const handleApplyBgChoiceAll = (choice: 'white' | 'transparent' | 'original') => {
    setStudioShots((prev) =>
      prev.map((s) => {
        const safeChoice =
          choice === 'transparent' && !s.cutoutPreviewUrl ? 'white' : choice;
        return {
          ...s,
          bgChoice: safeChoice,
          useOriginalInstead: safeChoice === 'original',
        };
      })
    );
  };

  const handleClearAllPhotos = () => {
    revokeObjectUrls();
    setPhotos([]);
    setStudioShots([]);
    setFailedBgPhotos([]);
    setCoverShotId(null);
    setSelectedCompareShotId(null);
    setActivePhotoIndex(0);
    setAiScanResult(null);
    setAiScanSource(null);
    setAiVerifiedConfirm(!barcodeAutofilled);
    setAiError('');
  };

  const updateSpecAt = (idx: number, patch: Partial<ProductSpecification>) => {
    setSpecifications((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch, confirmed: true } : row))
    );
  };

  const addSpecRow = () => {
    if (specifications.length >= 24) return;
    setSpecifications((prev) => [...prev, { label: '', value: '', confirmed: true }]);
  };

  const removeSpecRow = (idx: number) => {
    setSpecifications((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddFeature = () => {
    const clean = newFeatureDraft.trim().slice(0, 140);
    if (!clean || features.length >= 12) return;
    if (!features.some((f) => f.toLowerCase() === clean.toLowerCase())) {
      setFeatures((prev) => [...prev, clean]);
    }
    setNewFeatureDraft('');
  };

  const needsConfirmation = (label: string) =>
    fieldsRequiringConfirmation.some((f) => f.toLowerCase() === label.toLowerCase());

  const approvedGalleryOptions = useMemo(() => {
    return photos.map((p, idx) => ({
      id: p.id,
      url: p.previewUrl,
      label:
        idx === 0
          ? isHi
            ? 'मुख्य फ्रंट फ़ोटो'
            : 'Main Front Photo'
          : isHi
            ? `अतिरिक्त फ़ोटो ${idx + 1}`
            : `Additional Photo ${idx + 1}`,
    }));
  }, [photos, isHi]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    savingRef.current = true;
    setErrorMsg('');
    setSavedSummary(null);

    const materialId = editingMaterial?.id || draftMaterialIdRef.current;
    const resolvedShopId = editingMaterial?.shopId || shopId;
    const resolvedOwnerUid = editingMaterial?.ownerUid || ownerUid;

    try {
      const cleanName = itemName.trim();
      const cleanType = type.trim();
      const cleanBrand = company.trim();
      const cleanModel = model.trim();
      const cleanBarcode = barcode.trim().slice(0, 64);
      const cleanSku = sku.trim().slice(0, 64);
      const cleanBarcodeFormat = barcodeFormat.trim().slice(0, 32);
      const cleanUnit = unit.trim();
      const gstPctNum = Math.max(0, Number(gstPercent) || 0);
      const parsedMrp = Number(mrp);
      const validMrp = mrp.trim() && Number.isFinite(parsedMrp) && parsedMrp > 0 ? parsedMrp : undefined;

      if (cleanBarcode) {
        const bcCheck = validateAndClassifyUniversalBarcode(cleanBarcode, {
          declaredSymbology: cleanBarcodeFormat || undefined,
        });
        if (!bcCheck.supported || !bcCheck.valid) {
          setErrorMsg(
            isHi
              ? bcCheck.errorHi || 'बारकोड प्रारूप अमान्य है।'
              : bcCheck.errorEn || 'Invalid barcode format or check digit.'
          );
          return;
        }
        const dupCheck = await detectDuplicateBarcodeOrSku({
          barcode: cleanBarcode,
          sku: cleanSku || undefined,
          shopId,
          existingMaterials,
          currentProductId: editingMaterial?.id,
        }).catch(() => null);
        if (dupCheck?.hasShopDuplicate && dupCheck.shopDuplicateItem) {
          setErrorMsg(
            isHi
              ? `डुप्लीकेट ${dupCheck.shopDuplicateReason === 'sku' ? 'SKU' : 'बारकोड'}: "${dupCheck.shopDuplicateItem.name}" में पहले से मौजूद है। कृपया अलग कोड चुनें या मौजूदा प्रोडक्ट एडिट करें।`
              : `Duplicate ${dupCheck.shopDuplicateReason === 'sku' ? 'SKU' : 'Barcode'} already exists on "${dupCheck.shopDuplicateItem.name}".`
          );
          return;
        }
      }

      // Derive fallback selling price from first variant if retailer entered prices directly on variants
      const validVariantPrices = draftVariants
        .map((v) => Number(v.enteredPrice))
        .filter((n) => Number.isFinite(n) && n > 0);
      const parsedSale =
        Number(saleRate) > 0
          ? Number(saleRate)
          : validVariantPrices.length > 0
            ? Math.min(...validVariantPrices)
            : Number(saleRate);
      const parsedPurchase = Number(purchaseRate);
      const parsedStock = Number(stock);

      if (photos.length === 0) {
        setErrorMsg(
          isHi
            ? 'कृपया उत्पाद की कम से कम १ मुख्य फ़ोटो अपलोड करें (अधिकतम १२ फ़ोटो)।'
            : 'Please upload at least 1 Main Front Photo (1 to 12 photos supported).'
        );
        return;
      }
      if (cleanName.length < 2) {
        setErrorMsg(
          isHi
            ? 'कृपया कम से कम २ अक्षरों का उत्पाद नाम दर्ज करें।'
            : 'Please enter a Product Name of at least 2 characters.'
        );
        return;
      }
      if (!cleanType) {
        setErrorMsg(
          isHi ? 'कृपया उत्पाद श्रेणी चुनें या दर्ज करें।' : 'Please select or enter a product Category.'
        );
        return;
      }
      if (!cleanUnit) {
        setErrorMsg(isHi ? 'कृपया बिक्री इकाई चुनें।' : 'Please select a product Unit.');
        return;
      }
      if (!Number.isFinite(parsedSale) || parsedSale <= 0) {
        setErrorMsg(
          isHi
            ? 'कृपया बिक्री मूल्य (₹) हाथ से दर्ज करें — यह फ़ील्ड आवश्यक है।'
            : 'Please enter Selling Price (₹) manually — this field is required.'
        );
        saleRateInputRef.current?.focus();
        return;
      }
      if ((aiScanResult || barcodeAutofilled) && !aiVerifiedConfirm) {
        setErrorMsg(
          isHi
            ? 'AI या बारकोड से भरी गई जानकारी को सत्यापित किए बिना सीधे Publish नहीं किया जा सकता। कृपया नीचे सत्यापन चेकबॉक्स टिक करें।'
            : 'Please review and verify all auto-filled product details and tick the verification box before publishing.'
        );
        return;
      }
      const rawProductUrl = productSourceUrl.trim();
      const safeProductSourceUrl = rawProductUrl ? getValidHttpProductUrl(rawProductUrl) : '';
      if (rawProductUrl && !safeProductSourceUrl) {
        setErrorMsg(
          isHi
            ? 'कृपया https:// या http:// से शुरू होने वाला सही कंपनी / प्रोडक्ट लिंक दर्ज करें।'
            : 'Please enter a valid Company Website / Product Link starting with https:// or http://.'
        );
        return;
      }

      // Resolve final photos from AI Background Remover choices (White #FFFFFF, Transparent PNG, or Original)
    const approvedStudio = studioShots.filter((s) => s.approved);
    const getShotChoice = (shot: GeneratedStudioShot): 'white' | 'transparent' | 'original' =>
      shot.bgChoice || (shot.useOriginalInstead ? 'original' : 'white');
    const resolveShotUploadFile = (shot: GeneratedStudioShot): File => {
      const ch = getShotChoice(shot);
      if (ch === 'original') return shot.originalFile || shot.file;
      if (ch === 'transparent' && shot.cutoutFile) return shot.cutoutFile;
      return shot.file;
    };

    const orderedApprovedStudio = [...approvedStudio].sort((a, b) => {
      if (a.id === coverShotId) return -1;
      if (b.id === coverShotId) return 1;
      return (a.batchIndex ?? 99) - (b.batchIndex ?? 99);
    });

    const resolvedUploadEntries: Array<{
      previewKey: string;
      file?: File;
      existingUrl?: string;
    }> = (() => {
      if (orderedApprovedStudio.length > 0) {
        const itemsFromStudio: Array<{
          previewKey: string;
          file?: File;
          existingUrl?: string;
        }> = orderedApprovedStudio.map((shot) => ({
          previewKey: shot.originalPreviewUrl || shot.previewUrl,
          file: resolveShotUploadFile(shot),
        }));
        const usedBatchIndices = new Set(
          orderedApprovedStudio
            .map((s) => s.batchIndex)
            .filter((idx): idx is number => typeof idx === 'number')
        );
        photos.forEach((p, idx) => {
          if (p.existingUrl && !usedBatchIndices.has(idx)) {
            itemsFromStudio.push({ previewKey: p.previewUrl, existingUrl: p.existingUrl });
          }
        });
        return itemsFromStudio.slice(0, MAX_PRODUCT_PHOTOS);
      }
      return photos.map((p) => ({
        previewKey: p.previewUrl,
        file: p.file,
        existingUrl: p.existingUrl,
      }));
    })();

    const activeChoices = approvedStudio.map(getShotChoice);
    const resolvedBgMode: 'white' | 'transparent' | 'original' =
      activeChoices.length === 0
        ? editingMaterial?.bgMode || 'original'
        : activeChoices.every((c) => c === 'original')
          ? 'original'
          : activeChoices[0] === 'transparent'
            ? 'transparent'
            : 'white';
    const usesEnhancedBg =
      approvedStudio.length > 0 && activeChoices.some((c) => c !== 'original');

      setSaving(true);
      setUploadProgress({ done: 0, total: resolvedUploadEntries.length });

      const uploadRes = await uploadProductPhotosToStorage({
        shopId: resolvedShopId,
        ownerUid: resolvedOwnerUid,
        materialId,
        preserveOriginal: true,
        items: resolvedUploadEntries.map((entry) => ({
          file: entry.file,
          existingUrl: entry.existingUrl,
        })),
        onProgress: (done, total) => setUploadProgress({ done, total }),
      });

      // Map local previewUrl -> uploaded Storage URL so variants reference live uploaded URLs
      const previewToUploadedUrl = new Map<string, string>();
      resolvedUploadEntries.forEach((entry, i) => {
        const uploaded = uploadRes.photoUrls[i];
        if (uploaded) previewToUploadedUrl.set(entry.previewKey, uploaded);
      });

      // Upload any dedicated variant-specific files to Firebase Storage cleanly (also unmodified)
      const variantsWithFiles = draftVariants
        .map((v, idx) => ({ v, idx }))
        .filter((entry) => Boolean(entry.v.pendingFile));
      const uploadedVariantUrlsByIdx = new Map<number, string>();
      if (variantsWithFiles.length > 0) {
        const varUploadRes = await uploadProductPhotosToStorage({
          shopId: resolvedShopId,
          ownerUid: resolvedOwnerUid,
          materialId: `${materialId}-v`,
          preserveOriginal: true,
          items: variantsWithFiles.map((entry) => ({ file: entry.v.pendingFile })),
        });
        variantsWithFiles.forEach((entry, offset) => {
          const url = varUploadRes.photoUrls[offset];
          if (url) uploadedVariantUrlsByIdx.set(entry.idx, url);
        });
      }

      // Recalculate & finalize multi-variants
      const finalVariants: ProductVariant[] = draftVariants
        .map((v, idx) => {
          const enteredNum =
            Number(v.enteredPrice) > 0 ? Number(v.enteredPrice) : parsedSale;
          const resolvedVarPhoto =
            uploadedVariantUrlsByIdx.get(idx) ||
            (v.photoUrl ? previewToUploadedUrl.get(v.photoUrl) || v.photoUrl : undefined) ||
            (v.previewUrl ? previewToUploadedUrl.get(v.previewUrl) : undefined);

          return recalculateVariantPricing({
            variant: {
              id: v.id,
              label: v.label,
              color: v.color?.trim() || undefined,
              size: v.size?.trim() || undefined,
              ram: v.ram?.trim() || undefined,
              storage: v.storage?.trim() || undefined,
              material: v.material?.trim() || undefined,
              weight: v.weight?.trim() || undefined,
              sku: v.sku?.trim() || undefined,
              saleRate: enteredNum,
              stock: v.stock,
              photoUrl: resolvedVarPhoto,
            },
            gstPercent: gstPctNum,
            gstInclusive,
          });
        })
        .slice(0, 24);

      const pricing = calculateProductGstPricing({
        enteredPrice: parsedSale,
        gstPercent: gstPctNum,
        gstInclusive,
      });

      const cleanedSpecs = specifications
        .map((s) => ({
          label: s.label.trim().slice(0, 50),
          value: s.value.trim().slice(0, 140),
          confirmed: true,
        }))
        .filter((s) => s.label && s.value)
        .slice(0, 24);

      const cleanedFeatures = features
        .map((f) => f.trim().slice(0, 140))
        .filter(Boolean)
        .slice(0, 12);

      const searchKeywords = Array.from(
        new Set(
          [
            cleanName,
            cleanBrand,
            cleanModel,
            cleanBarcode,
            cleanType,
            subcategory.trim(),
            color.trim(),
            materialText.trim(),
            sizeText.trim(),
            weightText.trim(),
            packagingDetails.trim(),
            ...cleanedSpecs.map((s) => s.value),
            ...finalVariants.map((v) => v.label),
          ]
            .flatMap((chunk) => chunk.toLowerCase().split(/\s+/))
            .map((w) => w.replace(/[^a-z0-9]/g, '').slice(0, 40))
            .filter((w) => w.length >= 2)
        )
      ).slice(0, 20);

      const totalStock =
        finalVariants.length > 0
          ? resolveEffectiveVariantStock(
              {
                id: materialId,
                shopId: resolvedShopId,
                ownerUid: resolvedOwnerUid,
                type: cleanType,
                name: cleanName,
                company: cleanBrand,
                unit: cleanUnit,
                purchaseRate: 0,
                saleRate: pricing.basePrice,
                stock: Number.isFinite(parsedStock) && parsedStock >= 0 ? parsedStock : 1,
                gstPercent: pricing.gstPercent,
                listed: true,
                variants: finalVariants,
              },
              null
            )
          : Number.isFinite(parsedStock) && parsedStock >= 0
            ? parsedStock
            : 1;

      const resolvedBarcodeFmt =
        cleanBarcodeFormat ||
        (cleanBarcode
          ? validateAndClassifyUniversalBarcode(cleanBarcode).format
          : undefined);
      const hasInlineFallbackUrls = uploadRes.photoUrls.some((u) =>
        u.startsWith('data:image/')
      );

      const newMat: MaterialItem = {
        id: materialId,
        shopId: resolvedShopId,
        ownerUid: resolvedOwnerUid,
        type: cleanType.slice(0, 60),
        subcategory: subcategory.trim() ? subcategory.trim().slice(0, 80) : undefined,
        name: cleanName.slice(0, 120),
        company: cleanBrand.slice(0, 80),
        brand: cleanBrand ? cleanBrand.slice(0, 80) : undefined,
        model: cleanModel ? cleanModel.slice(0, 80) : undefined,
        barcode: cleanBarcode || undefined,
        sku: cleanSku || undefined,
        barcodeFormat: resolvedBarcodeFmt || undefined,
        mrp: validMrp,
        bgMode: resolvedBgMode,
        unit: cleanUnit.slice(0, 20),
        color: color.trim() ? color.trim().slice(0, 60) : undefined,
        material: materialText.trim() ? materialText.trim().slice(0, 80) : undefined,
        size: sizeText.trim() ? sizeText.trim().slice(0, 80) : undefined,
        weight: weightText.trim() ? weightText.trim().slice(0, 60) : undefined,
        packagingDetails: packagingDetails.trim()
          ? packagingDetails.trim().slice(0, 240)
          : undefined,
        additionalInfo: additionalInfo.trim() ? additionalInfo.trim().slice(0, 500) : undefined,
        productSourceUrl: safeProductSourceUrl || undefined,
        variant: variant.trim() ? variant.trim().slice(0, 120) : undefined,
        quantityLabel: quantityLabel.trim() ? quantityLabel.trim().slice(0, 60) : undefined,
        description: description.trim() ? description.trim().slice(0, 1000) : undefined,
        features: cleanedFeatures.length > 0 ? cleanedFeatures : undefined,
        specifications: cleanedSpecs.length > 0 ? cleanedSpecs : undefined,
        aiDetectedCategory: aiScanResult?.category || editingMaterial?.aiDetectedCategory,
        fieldsRequiringConfirmation: [],
        deliveryAvailable,
        aiAssisted: Boolean(
          aiScanResult?.identified || barcodeAutofilled || editingMaterial?.aiAssisted
        ),
        aiPhotoshootUsed: usesEnhancedBg || Boolean(editingMaterial?.aiPhotoshootUsed),
        photoshootStatus: usesEnhancedBg
          ? 'studio-enhanced'
          : editingMaterial?.photoshootStatus || 'none',
        confirmedByRetailer: true,
        searchKeywords: searchKeywords.length > 0 ? searchKeywords : undefined,
        purchaseRate:
          purchaseRate.trim() && Number.isFinite(parsedPurchase) && parsedPurchase >= 0
            ? parsedPurchase
            : 0,
        saleRate: pricing.basePrice,
        basePrice: pricing.basePrice,
        gstAmount: pricing.gstAmount,
        finalPrice: pricing.finalPrice,
        gstMode: pricing.gstMode,
        gstInclusive: pricing.gstInclusive,
        gstClassification: gstClassification.trim()
          ? gstClassification.trim().slice(0, 100)
          : undefined,
        hsnCode: hsnCode.trim() ? hsnCode.trim().slice(0, 16) : undefined,
        stock: totalStock,
        gstPercent: pricing.gstPercent,
        listed: editingMaterial ? editingMaterial.listed !== false : true,
        photoUrl: uploadRes.coverPhotoUrl || uploadRes.photoUrls[0],
        photoUrls: uploadRes.photoUrls.length > 0 ? uploadRes.photoUrls : undefined,
        // Never duplicate inline data:image/ fallback URLs into catalogPhotos (exceeds 1 MiB doc cap)
        catalogPhotos:
          usesEnhancedBg && uploadRes.photoUrls.length > 0 && !hasInlineFallbackUrls
            ? orderedApprovedStudio
                .slice(0, uploadRes.photoUrls.length)
                .map((shot, idx) => ({
                  id: shot.id,
                  angleKey: shot.angleKey,
                  label: shot.label,
                  url: uploadRes.photoUrls[idx],
                  approved: shot.approved,
                  sourceType:
                    getShotChoice(shot) === 'original'
                      ? ('original-upload' as const)
                      : ('studio-enhanced' as const),
                }))
            : undefined,
        variants: finalVariants.length > 0 ? finalVariants : undefined,
      };

      await onSaveMaterial(newMat);
      clearFormDraft(materialDraftKey);
      if (!editingMaterial) {
        clearStableDraftId(materialIdScope);
        draftMaterialIdRef.current = getOrCreateStableDraftId(
          materialIdScope,
          () => generateUniqueDocId('mat')
        );
      }

      setSavedSummary({
        name: newMat.name,
        photoCount: uploadRes.photoUrls.length || (uploadRes.coverPhotoUrl ? 1 : photos.length),
        priceLabel: isHi
          ? `अंतिम ₹${pricing.finalPrice.toLocaleString('en-IN')}/${newMat.unit} (मूल ₹${pricing.basePrice.toLocaleString('en-IN')} + ${pricing.gstPercent}% GST ₹${pricing.gstAmount.toLocaleString('en-IN')})`
          : `Final ₹${pricing.finalPrice.toLocaleString('en-IN')}/${newMat.unit} (Base ₹${pricing.basePrice.toLocaleString('en-IN')} + ${pricing.gstPercent}% GST ₹${pricing.gstAmount.toLocaleString('en-IN')})`,
      });

      if (!editingMaterial) {
        setItemName('');
        setSubcategory('');
        setCompany('');
        setModel('');
        setBarcode('');
        setSku('');
        setBarcodeFormat('');
        setMrp('');
        setColor('');
        setMaterialText('');
        setSizeText('');
        setWeightText('');
        setVariant('');
        setQuantityLabel('');
        setPackagingDetails('');
        setAdditionalInfo('');
        setProductSourceUrl('');
        setDescription('');
        setFeatures([]);
        setNewFeatureDraft('');
        setSpecifications(buildEmptySpecsForCategory(type));
        setSaleRate('');
        setPurchaseRate('');
        setGstInclusive(false);
        setGstClassification('');
        setHsnCode('');
        setFieldsRequiringConfirmation([]);
        revokeObjectUrls();
        setPhotos([]);
        setStudioShots([]);
        setFailedBgPhotos([]);
        setCoverShotId(null);
        setSelectedCompareShotId(null);
        setDraftVariants([]);
        setActivePhotoIndex(0);
        setAiScanResult(null);
        setAiScanSource(null);
        setBarcodeAutofilled(false);
        setBarcodeLookupResult(null);
        setBarcodeLookupError('');
        setDuplicateShopMatch(null);
        setLinkSuccessMsg('');
        setAiVerifiedConfirm(true);
        setAiError('');
        manualGstSelectedRef.current = false;
      }
    } catch (err) {
      console.error('[OPM Product Save Error]', {
        shopId: resolvedShopId,
        materialId,
        ownerUid: resolvedOwnerUid,
        error: err instanceof Error ? err.message : String(err),
      });
      const localDataPreserved =
        !editingMaterial &&
        saveFormDraft(materialDraftKey, {
          draftId: draftMaterialIdRef.current,
          type,
          subcategory,
          company,
          model,
          itemName,
          barcode,
          sku,
          barcodeFormat,
          mrp,
          color,
          materialText,
          sizeText,
          weightText,
          variant,
          quantityLabel,
          packagingDetails,
          additionalInfo,
          productSourceUrl,
          unit,
          purchaseRate,
          saleRate,
          stock,
          gstPercent,
          gstInclusive,
          gstClassification,
          hsnCode,
          description,
        });
      const firestoreMsg = formatFirestorePermissionError(err, { localDataPreserved });
      const isStorageErr =
        err instanceof Error &&
        (err.message.toLowerCase().includes('storage/') ||
          err.message.toLowerCase().includes('upload'));
      const friendly = isStorageErr
        ? formatStorageUploadError(err)
        : firestoreMsg ||
          (isHi
            ? 'उत्पाद सहेजा नहीं जा सका। कृपया अपना इंटरनेट कनेक्शन और लॉगिन सत्र जाँचें।'
            : 'Could not save product. Please check your internet connection and login session.');
      setErrorMsg(friendly);
    } finally {
      savingRef.current = false;
      setSaving(false);
      setUploadProgress(null);
    }
  };

  const activePhoto = photos[activePhotoIndex] || photos[0];
  const fileCountForAi = photos.filter((p) => Boolean(p.file)).length;
  const frontPhoto = photos[0];
  const secondPhoto = photos[1];
  const activeShopCategoryId = resolveCategoryIdFromShopType(selectedShopCat || shopType);
  const parsedMrpNum = Number(mrp);
  const parsedSalePreviewNum = Number(saleRate);
  const mrpDiscountPercent =
    Number.isFinite(parsedMrpNum) &&
    Number.isFinite(parsedSalePreviewNum) &&
    parsedMrpNum > parsedSalePreviewNum &&
    parsedSalePreviewNum > 0
      ? Math.round(((parsedMrpNum - parsedSalePreviewNum) / parsedMrpNum) * 100)
      : 0;

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* Shop Category Banner + Universal 17-Category Selector + Cost Disclosure */}
      <div className="bg-white rounded-3xl border border-[#CFE2FF] p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold text-[#1565C0] uppercase tracking-wide flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {shopName} · {editingMaterial ? t('product.editTitle') : 'Universal Smart Upload'}
              </span>
            </div>
            <h2 className="font-display font-extrabold text-base text-slate-900">
              {editingMaterial
                ? isHi
                  ? `${editingMaterial.name} का विवरण अपडेट करें`
                  : `Update details for ${editingMaterial.name}`
                : isHi
                  ? 'एडवांस्ड AI स्मार्ट प्रोडक्ट अपलोड (सभी 17 दुकान कैटेगरी)'
                  : 'Advanced AI Smart Product Upload (All 17 Shop Categories)'}
            </h2>
            <p className="text-[11px] text-slate-500">
              {isHi
                ? '1. Photo + AI Auto Fill · 2. लाइव बारकोड स्कैनर · 3. Manual एंट्री + AI बैकग्राउंड रिमूवर (Pure White व Transparent PNG)'
                : 'Photo + AI Auto Fill, Live Barcode Scanner, Manual Entry & AI Background Remover (Pure White #FFFFFF + Transparent PNG).'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {editingMaterial && onCancelEdit && (
              <button
                type="button"
                onClick={onCancelEdit}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                {t('common.cancel')}
              </button>
            )}
            {onUpdateShopCategory && (
              <button
                type="button"
                onClick={() => setShowCategoryPicker((v) => !v)}
                className="px-3 py-2 rounded-xl bg-[#EAF3FF] hover:bg-[#DCEBFF] text-[#1565C0] text-xs font-bold cursor-pointer shrink-0"
              >
                {showCategoryPicker ? t('common.close') : t('product.changeCategory')}
              </button>
            )}
          </div>
        </div>

        {/* All 17 Shop Categories Quick Switcher for Universal Product Form */}
        <div className="pt-1 border-t border-slate-100 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-bold text-slate-700">
              {isHi ? 'प्रोडक्ट शॉप कैटेगरी चुनें (सभी 17 उपलब्ध):' : 'Select Product Shop Category (All 17 Supported):'}
            </span>
            <span className="font-extrabold text-[#1565C0]">
              {formConfig.headerTitleHi}
            </span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {SHOP_CATEGORIES.map((cat) => {
              const active = activeShopCategoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleSelectUniversalShopCategory(cat.displayValue)}
                  className={`shrink-0 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#1565C0] text-white border-[#1565C0] shadow-xs'
                      : 'bg-slate-50 hover:bg-[#EAF3FF] text-slate-700 border-slate-200'
                  }`}
                >
                  <span>{cat.emoji}</span>
                  <span>{isHi ? cat.nameHi : cat.nameEn}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Transparent Built-In Zero-Extra-Cost AI & Scanner Info */}
        <div className="rounded-2xl bg-slate-50 border border-slate-200 px-3 py-2">
          <button
            type="button"
            onClick={() => setShowCostInfo((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-left text-[11px] font-bold text-slate-700 cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-[#1565C0] shrink-0" />
              <span>
                {isHi
                  ? 'बिल्ट-इन AI और स्कैनर सेवाएँ (₹0 अतिरिक्त भुगतान API)'
                  : 'Built-In AI, BG Removal & Barcode Engines (Zero Extra Paid APIs)'}
              </span>
            </span>
            {showCostInfo ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            )}
          </button>
          {showCostInfo && (
            <div className="mt-2 pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[10px] text-slate-600">
              <div className="rounded-xl bg-white border border-slate-200 p-2">
                <div className="font-extrabold text-slate-900">
                  {isHi ? 'AI प्रोडक्ट पहचान' : 'AI Vision Auto-Fill'}
                </div>
                <p className="mt-0.5">
                  {serviceCapabilities?.visionModel || 'gemini-4-hydrogen'} ·{' '}
                  {isHi ? 'बिल्ट-इन फ़ॉर्म ऑटो-फ़िल' : 'Server-side smart extraction'}
                </p>
              </div>
              <div className="rounded-xl bg-white border border-slate-200 p-2">
                <div className="font-extrabold text-slate-900">
                  {isHi ? 'AI बैकग्राउंड रिमूवर' : 'AI Background Remover'}
                </div>
                <p className="mt-0.5">
                  {serviceCapabilities?.bgRemoval?.perPhotoCostLabel ||
                    '₹0 / photo (Built-in Neural + Sharp)'}{' '}
                  · Pure #FFFFFF & PNG
                </p>
              </div>
              <div className="rounded-xl bg-white border border-slate-200 p-2">
                <div className="font-extrabold text-slate-900">
                  {isHi ? 'बारकोड स्कैनर व खोज' : 'Live Barcode & Catalog'}
                </div>
                <p className="mt-0.5">
                  {isHi
                    ? 'ऑन-डिवाइस कैमरा + ओपन डेटाबेस (₹0/स्कैन)'
                    : 'On-device ZXing/Detector + Open Facts (₹0/scan)'}
                </p>
              </div>
            </div>
          )}
        </div>

        {showCategoryPicker && onUpdateShopCategory && (
          <div className="pt-2 border-t border-slate-100">
            <ShopCategorySelector
              compact
              saving={changingCategory}
              selectedCategory={shopType || ''}
              onSelectCategory={async (nextCat) => {
                setChangingCategory(true);
                try {
                  await onUpdateShopCategory(nextCat);
                  handleSelectUniversalShopCategory(nextCat);
                  setShowCategoryPicker(false);
                } finally {
                  setChangingCategory(false);
                }
              }}
            />
          </div>
        )}
      </div>

      {/* 3-Mode Universal Upload Workflow */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4"
      >
        {/* Mandatory 3 Entry Mode Tabs */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setEntryMode('photo-ai')}
            className={`p-2.5 sm:p-3 rounded-2xl border text-left transition-all cursor-pointer ${
              entryMode === 'photo-ai'
                ? 'bg-[#1565C0] border-[#1565C0] text-white shadow-sm'
                : 'bg-slate-50 hover:bg-[#EAF3FF] border-slate-200 text-slate-800'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-extrabold">
              <Camera className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {isHi ? '1. PHOTO + AI' : '1. PHOTO + AI'}
              </span>
            </div>
            <div
              className={`text-[10px] mt-0.5 leading-tight ${
                entryMode === 'photo-ai' ? 'text-blue-100' : 'text-slate-500'
              }`}
            >
              {isHi ? 'फ़ोटो + AI Auto Fill + BG' : 'Camera/Gallery + BG Remover'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setEntryMode('barcode')}
            className={`p-2.5 sm:p-3 rounded-2xl border text-left transition-all cursor-pointer ${
              entryMode === 'barcode'
                ? 'bg-[#1565C0] border-[#1565C0] text-white shadow-sm'
                : 'bg-slate-50 hover:bg-[#EAF3FF] border-slate-200 text-slate-800'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-extrabold">
              <Barcode className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {isHi ? '2. BARCODE' : '2. BARCODE'}
              </span>
            </div>
            <div
              className={`text-[10px] mt-0.5 leading-tight ${
                entryMode === 'barcode' ? 'text-blue-100' : 'text-slate-500'
              }`}
            >
              {isHi ? 'लाइव कैमरा EAN / UPC' : 'Live EAN-13 / UPC Scanner'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setEntryMode('manual')}
            className={`p-2.5 sm:p-3 rounded-2xl border text-left transition-all cursor-pointer ${
              entryMode === 'manual'
                ? 'bg-[#1565C0] border-[#1565C0] text-white shadow-sm'
                : 'bg-slate-50 hover:bg-[#EAF3FF] border-slate-200 text-slate-800'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-extrabold">
              <PenLine className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {isHi ? '3. MANUAL' : '3. MANUAL'}
              </span>
            </div>
            <div
              className={`text-[10px] mt-0.5 leading-tight ${
                entryMode === 'manual' ? 'text-blue-100' : 'text-slate-500'
              }`}
            >
              {isHi ? 'स्वयं पूरी जानकारी भरें' : 'Category-Specific Entry'}
            </div>
          </button>
        </div>

        {/* Mode 2: Live Camera Universal Barcode & QR Scanner */}
        {entryMode === 'barcode' && (
          <LiveBarcodeScanner
            barcodeValue={barcode}
            onBarcodeChange={(val) => {
              setBarcode(val);
              setDuplicateShopMatch(null);
            }}
            onLookupBarcode={handleLookupBarcode}
            lookingUp={barcodeLookingUp}
            lookupResult={barcodeLookupResult}
            lookupError={barcodeLookupError}
            detectedFormat={barcodeFormat}
            onFallbackToPhoto={(code) => {
              if (code) setBarcode(code);
              setEntryMode('photo-ai');
            }}
            onFallbackToManual={(code) => {
              if (code) setBarcode(code);
              setEntryMode('manual');
            }}
            duplicateMatchSlot={
              duplicateShopMatch ? (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900 space-y-1">
                  <div className="font-extrabold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>
                      {isHi
                        ? `डुप्लीकेट ${duplicateShopMatch.reason === 'sku' ? 'SKU' : 'बारकोड'} मिला — "${duplicateShopMatch.item.name}"`
                        : `Duplicate ${duplicateShopMatch.reason === 'sku' ? 'SKU' : 'Barcode'} found on "${duplicateShopMatch.item.name}"`}
                    </span>
                  </div>
                  <p className="text-[11px]">
                    {isHi
                      ? 'यह कोड आपकी दुकान के पहले से मौजूद प्रोडक्ट से जुड़ा है। नया प्रोडक्ट सेव करने के लिए अलग बारकोड या कस्टम SKU बनाएँ।'
                      : 'This code is already assigned to another product in your shop. Generate a unique custom SKU or update the existing item.'}
                  </p>
                </div>
              ) : null
            }
            customSkuSlot={
              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800">
                    {isHi ? 'कस्टम SKU जनरेटर व बारकोड लेबल' : 'Custom Retailer SKU & Barcode Label'}
                  </span>
                  <button
                    type="button"
                    onClick={handleGenerateCustomSku}
                    className="px-3 py-1.5 rounded-lg bg-[#EAF3FF] hover:bg-[#DCEBFF] text-[#1565C0] text-[11px] font-bold cursor-pointer"
                  >
                    {isHi ? '+ नया SKU बनाएँ' : '+ Generate Custom SKU'}
                  </button>
                </div>
                {(sku || barcode) && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2 flex flex-col items-center gap-1.5">
                    <img
                      src={
                        encodeCode128BSvg(sku || barcode, {
                          productTitle: itemName || shopName,
                        }).dataUri
                      }
                      alt={`SKU ${sku || barcode}`}
                      className="max-h-20 w-auto object-contain"
                    />
                    <span className="text-[10px] font-mono font-bold text-slate-700">
                      SKU: {sku || barcode}
                    </span>
                  </div>
                )}
              </div>
            }
            linkToProductSlot={
              existingMaterials.length > 0 && (barcode.trim() || sku.trim()) ? (
                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                  <div className="text-xs font-extrabold text-slate-800">
                    {isHi
                      ? 'इस बारकोड को किसी पुराने प्रोडक्ट से लिंक करें'
                      : 'Link Barcode / SKU to Existing Firebase Product'}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={linkTargetProductId}
                      onChange={(e) => setLinkTargetProductId(e.target.value)}
                      className="flex-1 px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-[#1565C0]"
                    >
                      <option value="">
                        {isHi ? 'मौजूदा प्रोडक्ट चुनें...' : 'Select existing product...'}
                      </option>
                      {existingMaterials.slice(0, 100).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} {m.barcode ? `(${m.barcode})` : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!linkTargetProductId || linkingExisting}
                      onClick={() => void handleLinkScannedBarcodeToExisting()}
                      className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {linkingExisting
                        ? isHi
                          ? 'लिंक हो रहा है...'
                          : 'Linking...'
                        : isHi
                          ? 'Firebase से लिंक करें'
                          : 'Link Product'}
                    </button>
                  </div>
                  {linkSuccessMsg && (
                    <div className="text-[11px] font-bold text-emerald-700">{linkSuccessMsg}</div>
                  )}
                </div>
              ) : null
            }
          />
        )}

        {/* Mode 3 Helper Note */}
        {entryMode === 'manual' && (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 flex items-start gap-2">
            <PenLine className="w-4 h-4 text-[#1565C0] shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-slate-900">
                {isHi
                  ? `मैनुअल प्रोडक्ट एंट्री · ${formConfig.headerTitleHi}`
                  : `Manual Product Entry · ${formConfig.headerTitleHi}`}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isHi
                  ? 'कम से कम १ प्रोडक्ट फ़ोटो जोड़ें और नीचे चुनी गई कैटेगरी के अनुसार सभी विवरण भरें।'
                  : 'Attach at least 1 product photo below and fill out the category-specific fields directly.'}
              </p>
            </div>
          </div>
        )}

        {/* 1. Original Photo Upload System (1 to 12 Photos: Main Front + 2nd + Additional) */}
        <div className="rounded-2xl overflow-hidden border border-[#CFE2FF] bg-[#EAF3FF]/35 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="text-xs font-extrabold text-slate-900">
                {isHi
                  ? `प्रोडक्ट फ़ोटो (${photos.length}/${MAX_PRODUCT_PHOTOS})`
                  : `Product Photos (${photos.length}/${MAX_PRODUCT_PHOTOS})`}
              </span>
            </div>
            <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
              {isHi
                ? 'Original सुरक्षित · चाहें तो AI बैकग्राउंड हटाएँ'
                : 'Original Preserved · Optional Studio BG Removal'}
            </span>
          </div>

          {/* Dedicated Photo #1 (Main Front Photo) & Photo #2 Upload Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Slot 1: Main Front Photo */}
            <div className="rounded-2xl border border-[#CFE2FF] bg-white p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#1565C0]">
                  {isHi ? '1. मुख्य फ्रंट फ़ोटो (अनिवार्य)' : '1. Main Front Photo (Required)'}
                </span>
                {frontPhoto && (
                  <span className="text-[10px] font-bold bg-[#EAF3FF] text-[#1565C0] px-2 py-0.5 rounded">
                    {isHi ? 'फ्रंट तय' : 'Main Cover'}
                  </span>
                )}
              </div>

              <div className="relative h-32 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center">
                {frontPhoto ? (
                  <>
                    <img
                      src={frontPhoto.previewUrl}
                      alt={isHi ? 'मुख्य फ्रंट फ़ोटो' : 'Main Front Photo'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemovePhotoAt(0)}
                      aria-label={isHi ? 'फ्रंट फ़ोटो हटाएँ' : 'Remove Main Front Photo'}
                      className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-slate-900/75 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : (
                  <div className="text-center px-3 text-[11px] text-slate-500">
                    {isHi
                      ? 'प्रोडक्ट की सामने वाली असली फ़ोटो चुनें'
                      : 'Choose or click the original front view'}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label
                  className={`min-h-[40px] px-2.5 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer ${
                    aiScanning || saving ? 'opacity-50 pointer-events-none' : ''
                  }`}
                >
                  <Camera className="w-3.5 h-3.5 shrink-0" />
                  <span>{isHi ? 'कैमरा' : 'Camera'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={aiScanning || saving}
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        void handleFrontPhotoPicked(e.target.files);
                      }
                      e.currentTarget.value = '';
                    }}
                  />
                </label>

                <label
                  className={`min-h-[40px] px-2.5 rounded-xl border border-[#1565C0] bg-white hover:bg-[#EAF3FF] text-[#1565C0] font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer ${
                    aiScanning || saving ? 'opacity-50 pointer-events-none' : ''
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{isHi ? (frontPhoto ? 'बदलें' : 'गैलरी') : frontPhoto ? 'Replace' : 'Gallery'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={aiScanning || saving}
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        void handleFrontPhotoPicked(e.target.files);
                      }
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
              </div>
            </div>

            {/* Slot 2+: 2nd Photo & Additional Photos (#2 - #12) */}
            <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-800">
                  {isHi ? '2. दूसरी व अतिरिक्त फ़ोटो (#2–#12)' : '2. Second & Additional Photos (#2–#12)'}
                </span>
                <span className="text-[10px] font-bold text-slate-500 tabular-nums">
                  {Math.max(0, photos.length - 1)}/11 {isHi ? 'अतिरिक्त' : 'extra'}
                </span>
              </div>

              <div className="relative h-32 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center">
                {secondPhoto ? (
                  <>
                    <img
                      src={secondPhoto.previewUrl}
                      alt={isHi ? 'दूसरी फ़ोटो' : 'Second Product Photo'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain bg-white"
                    />
                    <span className="absolute top-1.5 left-1.5 bg-slate-900/75 text-white text-[10px] font-bold px-2 py-0.5 rounded">
                      {isHi ? 'फ़ोटो #2' : 'Photo #2'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemovePhotoAt(1)}
                      aria-label={isHi ? 'दूसरी फ़ोटो हटाएँ' : 'Remove 2nd Photo'}
                      className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-slate-900/75 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : (
                  <div className="text-center px-3 text-[11px] text-slate-500">
                    {isHi
                      ? 'दूसरा एंगल, बॉक्स, लेबल या पैकेजिंग की फ़ोटो जोड़ें (अधिकतम १२ कुल फ़ोटो)'
                      : 'Add back view, box, specifications label, or extra angles (up to 12 total)'}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label
                  className={`min-h-[40px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer ${
                    aiScanning || saving || photos.length >= MAX_PRODUCT_PHOTOS
                      ? 'opacity-50 pointer-events-none'
                      : ''
                  }`}
                >
                  <Camera className="w-3.5 h-3.5 shrink-0" />
                  <span>{isHi ? '+ कैमरा फ़ोटो' : '+ Camera Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={aiScanning || saving || photos.length >= MAX_PRODUCT_PHOTOS}
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        void handlePhotosPicked(e.target.files);
                      }
                      e.currentTarget.value = '';
                    }}
                  />
                </label>

                <label
                  className={`min-h-[40px] px-2.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-[#EAF3FF] hover:border-[#1565C0] text-slate-800 hover:text-[#1565C0] font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer ${
                    aiScanning || saving || photos.length >= MAX_PRODUCT_PHOTOS
                      ? 'opacity-50 pointer-events-none'
                      : ''
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {photos.length >= 2
                      ? isHi
                        ? `+ और चुनें (${photos.length}/12)`
                        : `+ Add More (${photos.length}/12)`
                      : isHi
                        ? '+ गैलरी से चुनें'
                        : '+ Add Gallery'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={aiScanning || saving || photos.length >= MAX_PRODUCT_PHOTOS}
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        void handlePhotosPicked(e.target.files);
                      }
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Large Preview + Active AI Scanning Overlay */}
          <div className="relative rounded-2xl overflow-hidden bg-white border border-slate-200">
            {activePhoto ? (
              <img
                src={activePhoto.previewUrl}
                alt={itemName || t('product.photoLabel')}
                referrerPolicy="no-referrer"
                className="w-full h-52 sm:h-60 object-contain bg-white"
              />
            ) : (
              <MaterialArtwork type={type || formConfig.defaultProductType} className="w-full h-40" />
            )}

            {activePhoto && (
              <span className="absolute top-2 left-2 bg-slate-900/80 text-white text-[10px] font-bold px-2.5 py-0.5 rounded-md tabular-nums">
                {activePhotoIndex === 0
                  ? isHi
                    ? `मुख्य फ्रंट फ़ोटो · 1/${photos.length}`
                    : `Main Front Photo · 1/${photos.length}`
                  : isHi
                    ? `अतिरिक्त फ़ोटो · ${activePhotoIndex + 1}/${photos.length}`
                    : `Additional Photo · ${activePhotoIndex + 1}/${photos.length}`}
              </span>
            )}

            {aiScanning && (
              <div className="absolute inset-0 bg-[#1565C0]/90 flex flex-col items-center justify-center text-white p-4 text-center gap-2">
                <Loader2 className="w-8 h-8 animate-spin text-amber-300" />
                <div className="font-display font-bold text-sm">
                  {aiScanSource === 'link'
                    ? isHi
                      ? 'AI कंपनी / प्रोडक्ट लिंक व फ़ोटो से जानकारी निकाल रहा है...'
                      : 'AI is reading Company / Product Link & photos...'
                    : isHi
                      ? `AI सभी ${fileCountForAi} असली फ़ोटो जांचकर फॉर्म भर रहा है...`
                      : `AI is inspecting ${fileCountForAi} original photo${fileCountForAi === 1 ? '' : 's'}...`}
                </div>
                <p className="text-[11px] text-blue-100 max-w-xs">
                  {isHi
                    ? 'नाम, ब्रांड, कैटेगरी, मॉडल, रंग, साइज, वज़न, पैकेजिंग व अन्य जानकारी भरी जा रही है — कोई भी फ़ोटो बदली नहीं जा रही।'
                    : 'Auto-filling name, brand, specs, size, weight, colour, material & packaging without altering any photo.'}
                </p>
              </div>
            )}
          </div>

          {/* 1-12 Thumbnail Gallery Strip */}
          {photos.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-600 font-semibold">
                <span>
                  {isHi
                    ? 'फ़ोटो गैलरी: पहली फ़ोटो Main Front रहती है। किसी भी अतिरिक्त फ़ोटो को Front बना सकते हैं।'
                    : 'Gallery: Photo #1 is Main Front Photo; tap any additional photo to set as Front.'}
                </span>
                <span className="tabular-nums font-bold">{photos.length}/12</span>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {photos.map((p, idx) => (
                  <div
                    key={p.id}
                    className={`relative shrink-0 w-16 h-16 rounded-xl overflow-hidden border-2 bg-white cursor-pointer ${
                      idx === activePhotoIndex
                        ? 'border-[#1565C0] ring-2 ring-[#1565C0]/20'
                        : 'border-slate-200'
                    }`}
                    onClick={() => setActivePhotoIndex(idx)}
                  >
                    <img
                      src={p.previewUrl}
                      alt={`Photo ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    {idx === 0 ? (
                      <span className="absolute bottom-0 inset-x-0 bg-[#1565C0]/95 text-white text-[9px] font-bold text-center py-0.5">
                        {isHi ? 'फ्रंट' : 'Front'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMakeCoverPhoto(idx);
                        }}
                        className="absolute bottom-0 inset-x-0 bg-slate-900/75 hover:bg-[#1565C0] text-white text-[8px] font-bold text-center py-0.5 cursor-pointer"
                      >
                        {isHi ? 'Front बनाएँ' : 'Make Front'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemovePhotoAt(idx);
                      }}
                      aria-label={`Remove photo ${idx + 1}`}
                      className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-slate-900/75 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Action Row: Re-Analyze Photos with AI / Clear All */}
          {photos.length > 0 && (
            <div className="flex items-center gap-2">
              {fileCountForAi > 0 && (
                <button
                  type="button"
                  disabled={aiScanning || saving}
                  onClick={() => void runCombinedAiScan(photos)}
                  className="flex-1 min-h-[42px] px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[#2800B8] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isHi
                      ? `AI से सभी ${fileCountForAi} फ़ोटो दोबारा भरें`
                      : `AI Auto-Fill from ${fileCountForAi} Photo${fileCountForAi === 1 ? '' : 's'}`}
                  </span>
                </button>
              )}
              <button
                type="button"
                disabled={aiScanning || saving}
                onClick={handleClearAllPhotos}
                aria-label="Clear all photos"
                className="min-h-[42px] px-3 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span className="hidden sm:inline">{isHi ? 'सभी हटाएँ' : 'Clear'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Per-Photo Auto BG Retry Alert (ensures zero silent drops on transient errors) */}
        {failedBgPhotos.length > 0 && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-amber-950">
              <span>
                {isHi
                  ? `${failedBgPhotos.length} फ़ोटो का बैकग्राउंड प्रोसेस नहीं हो सका (मूल फ़ोटो सुरक्षित हैं)`
                  : `${failedBgPhotos.length} photo(s) failed background cleanup (originals are preserved)`}
              </span>
              <button
                type="button"
                disabled={studioRunning}
                onClick={() =>
                  void runBatchBgRemoval(photos, aiScanResult, {
                    onlyPhotoIds: new Set(failedBgPhotos.map((f) => f.photoId)),
                    preserveExistingShots: true,
                  })
                }
                className="px-2.5 py-1 rounded-lg bg-amber-900 hover:bg-amber-950 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                {isHi ? 'सभी Retry करें' : 'Retry All Failed'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {failedBgPhotos.map((failed) => {
                const isRetrying = retryingBgPhotoId === failed.photoId;
                return (
                  <div
                    key={failed.photoId}
                    className="flex items-center gap-2.5 bg-white border border-amber-200 rounded-xl p-2"
                  >
                    <img
                      src={failed.previewUrl}
                      alt={`Photo ${failed.index + 1}`}
                      className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-extrabold text-slate-900">
                        {isHi ? `फ़ोटो #${failed.index + 1}` : `Photo #${failed.index + 1}`}
                      </div>
                      <div className="text-[10px] text-amber-800 truncate">{failed.message}</div>
                    </div>
                    <button
                      type="button"
                      disabled={isRetrying || studioRunning}
                      onClick={() => void handleRetryFailedBgPhoto(failed.photoId)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#1565C0] hover:bg-[#0D47A1] text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {isRetrying ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3" />
                      )}
                      <span>{isHi ? 'Retry' : 'Retry'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 1B. AI Background Remover + Changer (Pure White #FFFFFF / Transparent PNG / Original for 1–12 Photos) */}
        <AiPhotoshootStudio
          productName={itemName}
          sourcePhotoCount={photos.length}
          hasSourcePhoto={fileCountForAi > 0}
          scanning={aiScanning}
          studioRunning={studioRunning}
          studioProgress={studioProgress}
          aiScanResult={aiScanResult}
          studioShots={studioShots}
          coverShotId={coverShotId}
          selectedCompareShotId={selectedCompareShotId}
          hasExtraAnglePhoto={photos.length > 1}
          reEnhancingShotId={reEnhancingShotId}
          onGenerateStudio={() => void runBatchBgRemoval(photos)}
          onGenerateCatalogAnglesFromCover={() => void handleGenerateCatalogAnglesFromCover()}
          onUploadExtraAngle={(file) => void handlePhotosPicked([file])}
          onToggleApproveShot={handleToggleApproveShot}
          onToggleUseOriginal={handleToggleUseOriginal}
          onSetBgChoice={handleSetBgChoice}
          onApplyBgChoiceAll={handleApplyBgChoiceAll}
          onReEnhanceShot={(shotId) => void handleReEnhanceSingleShot(shotId)}
          onSelectCompareShot={setSelectedCompareShotId}
          onSetCoverShot={(shotId) => {
            setCoverShotId(shotId);
            setSelectedCompareShotId(shotId);
          }}
        />

        {/* 2. Company Website / Product Link AI Extraction Option */}
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/45 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="opm-product-source-url"
              className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5"
            >
              <Globe className="w-4 h-4 text-[#2800B8]" />
              <span>
                {isHi
                  ? 'कंपनी वेबसाइट / प्रोडक्ट लिंक (वैकल्पिक — AI ऑटो-फ़िल)'
                  : 'Company Website / Product Link (Optional AI Auto-Fill)'}
              </span>
            </label>
            {aiScanResult?.linkMetadata?.fetchedOk && (
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                {isHi ? 'लिंक पढ़ा गया' : 'Link Read'}{' '}
                {aiScanResult.linkMetadata.domain ? `· ${aiScanResult.linkMetadata.domain}` : ''}
              </span>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="opm-product-source-url"
                type="url"
                value={productSourceUrl}
                onChange={(e) => setProductSourceUrl(e.target.value)}
                placeholder="https://company.com/product-page"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-indigo-200 bg-white text-xs sm:text-sm font-medium text-slate-900 outline-none focus:border-[#2800B8]"
              />
            </div>
            <button
              type="button"
              disabled={aiScanning || saving || !productSourceUrl.trim()}
              onClick={() => void runCombinedAiScan(photos, productSourceUrl)}
              className="min-h-[42px] px-4 rounded-xl bg-[#2800B8] hover:bg-[#1E008C] text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
            >
              {aiScanning && aiScanSource === 'link' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {isHi
                  ? fileCountForAi > 0
                    ? 'लिंक व फ़ोटो से भरें'
                    : 'लिंक से जानकारी भरें'
                  : fileCountForAi > 0
                    ? 'Auto-Fill Link + Photos'
                    : 'Fetch from Link'}
              </span>
            </button>
          </div>
          <p className="text-[11px] text-slate-600">
            {isHi
              ? 'कंपनी या ब्रांड पेज का लिंक पेस्ट करें — AI फीचर्स, स्पेसिफिकेशन, वज़न, पैकेजिंग और विवरण निकालकर फॉर्म में भर देगा (बिक्री मूल्य व स्टॉक आप स्वयं भरेंगे)।'
              : 'Paste an official brand or product URL to extract specifications, weight, packaging, features & description alongside your photos.'}
          </p>
          {aiScanResult?.linkMetadata?.warning && (
            <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5">
              {aiScanResult.linkMetadata.warning}
            </p>
          )}
        </div>

        {/* Photo / Link / Barcode Auto-Fill Feedback & Mandatory Verification Gate */}
        {(aiScanResult || barcodeAutofilled) && !aiScanning && (
          <div
            className={`rounded-2xl p-3.5 text-xs border space-y-2.5 ${
              aiVerifiedConfirm
                ? 'bg-emerald-50/75 border-emerald-300 text-emerald-950'
                : 'bg-amber-50 border-amber-300 text-amber-950'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5 font-bold">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#1565C0] shrink-0" />
                <span>
                  {barcodeAutofilled && !aiScanResult
                    ? isHi
                      ? 'बारकोड से प्रोडक्ट की जानकारी भर दी गई है — कृपया जाँचकर सत्यापित करें'
                      : 'Barcode lookup pre-filled details below — please review and verify before publishing'
                    : aiScanResult?.identified
                      ? isHi
                        ? 'AI ने उत्पाद पहचानकर नीचे फॉर्म भर दिया है — कृपया जाँचकर सत्यापित करें'
                        : 'AI pre-filled the form below — please review and verify before publishing'
                      : t('product.aiScanFailed')}
                </span>
              </div>
              {aiScanResult && (
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                  {aiScanResult.confidence === 'high'
                    ? isHi
                      ? 'उच्च सटीकता'
                      : 'High Confidence'
                    : isHi
                      ? 'जाँच आवश्यक'
                      : 'Check Carefully'}
                </span>
              )}
            </div>
            {aiScanResult?.confidenceNote && (
              <p className="text-[11px] opacity-90">{aiScanResult.confidenceNote}</p>
            )}
            {fieldsRequiringConfirmation.length > 0 && (
              <p className="text-[11px] font-semibold text-amber-900">
                {isHi ? 'खाली/अस्पष्ट फ़ील्ड स्वयं भरें:' : 'Please check & complete if available:'}{' '}
                {fieldsRequiringConfirmation.join(', ')}
              </p>
            )}
            <label className="flex items-start gap-2.5 pt-1 cursor-pointer bg-white rounded-xl p-2.5 border border-amber-300 shadow-xs">
              <input
                type="checkbox"
                checked={aiVerifiedConfirm}
                onChange={(e) => setAiVerifiedConfirm(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#1565C0] shrink-0"
              />
              <span className="text-[11px] font-extrabold text-slate-900 leading-snug">
                {isHi
                  ? 'मैंने AI / बारकोड द्वारा भरी गई सभी जानकारी (नाम, ब्रांड, कैटेगरी, बारकोड, MRP, बिक्री मूल्य, स्टॉक व पैकेजिंग) की जाँच व पुष्टि कर ली है। *'
                  : 'I have reviewed and verified all auto-filled product details, barcode, MRP, GST/HSN, selling price, and stock before publishing. *'}
              </span>
            </label>
          </div>
        )}

        {aiError && !aiScanning && (
          <div className="rounded-2xl p-3 bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
            {aiError}
          </div>
        )}

        {/* Editable 14-Field Smart Product Form */}
        <div className="space-y-3 pt-1">
          <label className="block">
            <span className="text-xs font-semibold text-slate-700">
              {t('product.nameLabel')}
            </span>
            <input
              type="text"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder={isHi ? 'जैसे, सैमसंग गैलेक्सी A55 / अल्ट्राटेक सीमेंट' : 'e.g. Samsung Galaxy A55 / UltraTech PPC Cement / Pure Basmati Rice'}
              className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0] focus:bg-white"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-semibold text-slate-700">
                {t('product.typeLabel')}
              </span>
              <input
                type="text"
                list="opm-product-categories"
                value={type}
                onChange={(e) => handleCategoryChange(e.target.value)}
                placeholder={isHi ? 'श्रेणी चुनें या लिखें (Mobile Phones, Cement, Grocery...)' : 'Select or type category (Mobile Phones, Cement, Clothing...)'}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0] focus:bg-white"
              />
              <datalist id="opm-product-categories">
                {mergedCategories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700">
                {isHi ? 'ब्रांड / कंपनी' : 'Brand Name / Company'}
              </span>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder={isHi ? 'जैसे, सैमसंग, अल्ट्राटेक, नाइकी (वैकल्पिक)' : 'e.g. Samsung, UltraTech, Nike, Amul'}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="block">
              <span className="text-xs font-semibold text-slate-700">
                {isHi ? 'सब-कैटेगरी' : 'Subcategory'}
              </span>
              <input
                type="text"
                value={subcategory}
                onChange={(e) => setSubcategory(e.target.value)}
                placeholder={isHi ? 'जैसे, सलवार सूट / 5G फ़ोन' : 'e.g. Salwar Suit / 5G Phone'}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700">
                {isHi ? 'रंग (Colour)' : 'Colour'}
              </span>
              <input
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder={isHi ? 'जैसे, मैरून / काला' : 'e.g. Maroon / Black'}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700">
                {isHi ? 'मटेरियल (Material)' : 'Material'}
              </span>
              <input
                type="text"
                value={materialText}
                onChange={(e) => setMaterialText(e.target.value)}
                placeholder={isHi ? 'जैसे, कॉटन / स्टील / प्लास्टिक' : 'e.g. Cotton / Steel / Plastic'}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700">
                {isHi ? 'साइज (Size)' : 'Size'}
              </span>
              <input
                type="text"
                value={sizeText}
                onChange={(e) => setSizeText(e.target.value)}
                placeholder={isHi ? 'जैसे, L / UK 8 / 8GB+128GB' : 'e.g. M / UK 8 / 8GB+128GB'}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block">
              <span className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                <span>{isHi ? 'मॉडल नंबर (Model Number)' : 'Model Number'}</span>
                {needsConfirmation('Model') && !model.trim() && (
                  <span className="text-[10px] font-bold text-amber-700">Check</span>
                )}
              </span>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={isHi ? 'जैसे, SM-A556E / 53 ग्रेड' : 'e.g. SM-A556E / Pro'}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700">
                {isHi ? 'वज़न (Weight)' : 'Weight'}
              </span>
              <input
                type="text"
                value={weightText}
                onChange={(e) => setWeightText(e.target.value)}
                placeholder={isHi ? 'जैसे, 500 ग्राम / 50 किग्रा / 1.2 किग्रा' : 'e.g. 500 g / 50 Kg / 1.2 Kg'}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700">
                {t('product.packQtyLabel')}
              </span>
              <input
                type="text"
                value={quantityLabel}
                onChange={(e) => setQuantityLabel(e.target.value)}
                placeholder={isHi ? 'जैसे, ५० किग्रा, १ लीटर, १ नग' : 'e.g. 50 Kg, 1 Litre, 1 Piece'}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-semibold text-slate-700">
                {isHi ? 'पैकेजिंग विवरण (Packaging Details)' : 'Packaging Details'}
              </span>
              <input
                type="text"
                value={packagingDetails}
                onChange={(e) => setPackagingDetails(e.target.value)}
                placeholder={isHi ? 'जैसे, सील्ड बॉक्स, ज़िप पाउच, चार्जर सहित' : 'e.g. Sealed Box, Zip Pouch, Includes Charger & Cable'}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-medium text-slate-900 outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700">
                {isHi ? 'अतिरिक्त प्रकार / वैरिएंट' : 'Style / Quality Tag'}
              </span>
              <input
                type="text"
                value={variant}
                onChange={(e) => setVariant(e.target.value)}
                placeholder={isHi ? 'जैसे, कढ़ाई वर्क / प्रीमियम ग्रेड' : 'e.g. Embroidered / Grade A'}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </label>
          </div>

          {/* Dynamic Category-Specific Specifications */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-extrabold text-slate-900">
                  {isHi
                    ? `श्रेणी-विशिष्ट विवरण (${categoryProfile.label})`
                    : `Category Specifications (${categoryProfile.label})`}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {isHi
                    ? 'अधूरे या अस्पष्ट मान स्वयं भरें/सुधारें — AI बिना सबूत कोई आकार या वज़न नहीं जोड़ता।'
                    : 'Only verified details are pre-filled. Confirm or complete any blank attributes below.'}
                </p>
              </div>
              <button
                type="button"
                onClick={addSpecRow}
                className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-[#EAF3FF] border border-slate-200 text-[#1565C0] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isHi ? 'फ़ील्ड जोड़ें' : 'Add Spec'}</span>
              </button>
            </div>

            <div className="space-y-2">
              {specifications.map((spec, idx) => {
                const flagged = spec.label && needsConfirmation(spec.label) && !spec.value.trim();
                return (
                  <div key={`${spec.label}-${idx}`} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={spec.label}
                      onChange={(e) => updateSpecAt(idx, { label: e.target.value })}
                      placeholder={isHi ? 'विशेषता नाम' : 'Attribute'}
                      className="col-span-5 px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 outline-none focus:border-[#1565C0]"
                    />
                    <div className="col-span-6 relative">
                      <input
                        type="text"
                        value={spec.value}
                        onChange={(e) => updateSpecAt(idx, { value: e.target.value })}
                        placeholder={flagged ? 'Please verify & enter' : 'Enter value'}
                        className={`w-full px-2.5 py-2 rounded-xl border text-xs font-semibold text-slate-900 outline-none focus:border-[#1565C0] ${
                          flagged
                            ? 'border-amber-300 bg-amber-50/70 placeholder:text-amber-700'
                            : 'border-slate-200 bg-white'
                        }`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeSpecRow(idx)}
                      aria-label="Remove specification"
                      className="col-span-1 h-8 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Product Highlights / Features */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2">
            <span className="text-xs font-extrabold text-slate-800 block">
              {isHi ? 'प्रोडक्ट फ़ीचर्स / मुख्य विशेषताएँ' : 'Product Features & Highlights'}
            </span>
            {features.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {features.map((feat, idx) => (
                  <span
                    key={`${feat}-${idx}`}
                    className="inline-flex items-center gap-1.5 bg-white border border-slate-200 text-slate-800 text-[11px] font-semibold px-2.5 py-1 rounded-lg"
                  >
                    <span>{feat}</span>
                    <button
                      type="button"
                      onClick={() => setFeatures((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      aria-label={`Remove feature ${feat}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newFeatureDraft}
                onChange={(e) => setNewFeatureDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddFeature();
                  }
                }}
                placeholder={isHi ? 'जैसे, तेज़ चार्जिंग / १००% सूती / वॉटरप्रूफ़' : 'Add a feature (e.g. Fast Charging / 100% Cotton / Waterproof)'}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900 outline-none focus:border-[#1565C0]"
              />
              <button
                type="button"
                onClick={handleAddFeature}
                className="px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-[#EAF3FF] text-[#1565C0] text-xs font-bold cursor-pointer"
              >
                + {isHi ? 'जोड़ें' : 'Add'}
              </button>
            </div>
          </div>

          {/* Barcode, SKU, Symbology & MRP (Optional) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
            <label className="block">
              <span className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <Barcode className="w-3.5 h-3.5 text-[#1565C0]" />
                  <span>{isHi ? 'बारकोड नंबर (Barcode)' : 'Barcode / EAN / UPC'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setEntryMode('barcode')}
                  className="text-[10px] font-bold text-[#1565C0] hover:underline cursor-pointer"
                >
                  {isHi ? 'स्कैन करें' : 'Scan'}
                </button>
              </span>
              <input
                type="text"
                value={barcode}
                onChange={(e) => {
                  setBarcode(e.target.value);
                  setDuplicateShopMatch(null);
                }}
                onBlur={() => {
                  if (barcode.trim() || sku.trim()) {
                    void runDuplicateCheck(barcode.trim(), sku.trim());
                  }
                }}
                placeholder={isHi ? 'जैसे, 8901058851234 (वैकल्पिक)' : 'e.g. 8901058851234 (Optional)'}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0] tabular-nums"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                <span>{isHi ? 'कस्टम SKU कोड (वैकल्पिक)' : 'Custom SKU Code (Optional)'}</span>
                <button
                  type="button"
                  onClick={handleGenerateCustomSku}
                  className="text-[10px] font-bold text-[#1565C0] hover:underline cursor-pointer"
                >
                  {isHi ? 'ऑटो बनाएँ' : 'Auto Generate'}
                </button>
              </span>
              <input
                type="text"
                value={sku}
                onChange={(e) => {
                  setSku(e.target.value);
                  setDuplicateShopMatch(null);
                }}
                onBlur={() => {
                  if (barcode.trim() || sku.trim()) {
                    void runDuplicateCheck(barcode.trim(), sku.trim());
                  }
                }}
                placeholder={isHi ? 'जैसे, OPM-SHP-1234' : 'e.g. OPM-SHP-1234'}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0] tabular-nums"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700">
                {isHi ? 'बारकोड फ़ॉर्मेट (14 समर्थित)' : 'Barcode Format (14 Supported)'}
              </span>
              <select
                value={barcodeFormat}
                onChange={(e) => setBarcodeFormat(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0]"
              >
                <option value="">{isHi ? 'स्वचालित पहचान (Auto)' : 'Auto Detect'}</option>
                {ALL_SUPPORTED_BARCODE_FORMATS.map((fmt) => (
                  <option key={fmt} value={fmt}>
                    {fmt}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                <span>{isHi ? 'MRP मूल्य (₹) — वैकल्पिक' : 'MRP (₹) — Optional'}</span>
                {mrpDiscountPercent > 0 && (
                  <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                    {mrpDiscountPercent}% OFF
                  </span>
                )}
              </span>
              <input
                type="number"
                min={0}
                step="any"
                value={mrp}
                onChange={(e) => setMrp(e.target.value)}
                placeholder={isHi ? 'बॉक्स पर छपा MRP (₹)' : 'Printed MRP on pack (₹)'}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0] tabular-nums"
              />
              {Number.isFinite(parsedMrpNum) &&
                parsedMrpNum > 0 &&
                Number.isFinite(parsedSalePreviewNum) &&
                parsedSalePreviewNum > parsedMrpNum && (
                  <span className="text-[10px] font-semibold text-amber-700 mt-0.5 block">
                    {isHi
                      ? 'बिक्री मूल्य MRP से अधिक है — कृपया जाँच लें।'
                      : 'Selling price is above MRP — please double check.'}
                  </span>
                )}
            </label>
          </div>

          {/* Automatic GST Calculator, Selling Price, Unit & Stock */}
          <ProductGstCalculatorCard
            enteredPrice={saleRate}
            onEnteredPriceChange={setSaleRate}
            gstPercent={gstPercent}
            onGstPercentChange={setGstPercent}
            gstInclusive={gstInclusive}
            onGstInclusiveChange={setGstInclusive}
            gstClassification={gstClassification}
            onGstClassificationChange={setGstClassification}
            hsnCode={hsnCode}
            onHsnCodeChange={setHsnCode}
            onGstManualSelect={() => {
              manualGstSelectedRef.current = true;
            }}
            productName={itemName}
            category={type}
            brand={company}
            priceInputRef={saleRateInputRef}
            priceBadge={isHi ? 'विक्रेता द्वारा निर्धारित (अति आवश्यक)' : 'Confirm Selling Price (Required)'}
            extraFieldsSlot={
              <>
                <label className="block">
                  <span className="sr-only">{t('product.unitLabel')}</span>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#CFE2FF] bg-white text-sm font-semibold text-slate-900 outline-none focus:border-[#1565C0]"
                  >
                    <option value="">{t('product.unitLabel')}</option>
                    {mergedUnits.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="sr-only">{t('product.stockLabel')}</span>
                  <div className="flex items-center rounded-xl border border-[#CFE2FF] bg-white px-2.5">
                    <span className="text-[11px] font-semibold text-slate-500 mr-1.5 shrink-0">
                      {isHi ? 'स्टॉक:' : 'Stock:'}
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={stock}
                      onChange={(e) => setStock(e.target.value)}
                      placeholder="25"
                      className="w-full py-2.5 text-sm font-semibold text-slate-900 outline-none tabular-nums"
                    />
                  </div>
                </label>
              </>
            }
          />

          {/* Multi-Variant Editor (Color, Size, RAM, Storage, Material, Weight with Price/Stock/Photo) */}
          <ProductVariantsEditor
            category={type || shopType || ''}
            defaultPrice={saleRate}
            gstPercent={Math.max(0, Number(gstPercent) || 0)}
            gstInclusive={gstInclusive}
            approvedGalleryOptions={approvedGalleryOptions}
            variants={draftVariants}
            onChange={setDraftVariants}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-600">
                {t('product.purchaseRateLabel')}
              </span>
              <input
                type="number"
                min={0}
                step="any"
                value={purchaseRate}
                onChange={(e) => setPurchaseRate(e.target.value)}
                placeholder={t('common.optional')}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-semibold text-slate-900 outline-none tabular-nums focus:border-[#1565C0] focus:bg-white"
              />
            </label>

            <div className="flex flex-col justify-end">
              <label className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 cursor-pointer">
                <span className="flex items-center gap-2 text-xs font-bold text-slate-800">
                  <Truck className="w-4 h-4 text-[#1565C0]" />
                  <span>{isHi ? 'होम डिलीवरी उपलब्ध है' : 'Home Delivery Available'}</span>
                </span>
                <input
                  type="checkbox"
                  checked={deliveryAvailable}
                  onChange={(e) => setDeliveryAvailable(e.target.checked)}
                  className="w-4 h-4 accent-[#1565C0]"
                />
              </label>
            </div>
          </div>

          <label className="block">
            <span className="text-xs font-semibold text-slate-700">
              {t('product.descLabel')}
            </span>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={isHi ? 'उत्पाद का पूरा विवरण, उपयोग, गुणवत्ता या देखभाल संबंधी जानकारी...' : 'Detailed product description, quality highlights, usage, or care notes...'}
              className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-medium text-slate-900 outline-none focus:border-[#1565C0] focus:bg-white resize-y"
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-slate-700">
              {isHi
                ? 'अतिरिक्त उपलब्ध उत्पाद जानकारी (Warranty, Care, Compatibility आदि)'
                : 'Additional Available Product Info (Warranty, Care, Compatibility, Certifications)'}
            </span>
            <textarea
              rows={2}
              value={additionalInfo}
              onChange={(e) => setAdditionalInfo(e.target.value)}
              placeholder={isHi ? 'जैसे, १ वर्ष की ब्रांड वारंटी, FSSAI प्रमाणित, उपयोग निर्देश...' : 'e.g. 1 Year Brand Warranty, BIS/FSSAI certified, care or usage notes...'}
              className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm font-medium text-slate-900 outline-none focus:border-[#1565C0] focus:bg-white resize-y"
            />
          </label>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span className="break-words">{errorMsg}</span>
            </div>
            <button
              type="submit"
              disabled={saving || aiScanning || studioRunning}
              className="shrink-0 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isHi ? 'दोबारा प्रयास करें' : 'Retry Save'}</span>
            </button>
          </div>
        )}

        {savedSummary && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-2">
            <div className="flex items-center gap-2 font-bold">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
              <span>
                {t('product.savedToast', {
                  name: `${savedSummary.name} · ${savedSummary.photoCount} photo(s) · ${savedSummary.priceLabel}`,
                  shop: shopName,
                })}
              </span>
            </div>
            {onViewMyShop && (
              <button
                type="button"
                onClick={onViewMyShop}
                className="px-3.5 py-1.5 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-[11px] cursor-pointer"
              >
                {t('product.viewMyShopBtn')} →
              </button>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={
            saving ||
            aiScanning ||
            studioRunning ||
            Boolean((aiScanResult || barcodeAutofilled) && !aiVerifiedConfirm)
          }
          className="w-full min-h-[48px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-[#1565C0]/20 cursor-pointer disabled:opacity-60"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Check className="w-4 h-4" />
          )}
          <span>
            {saving
              ? isHi
                ? `मूल फ़ोटो अपलोड (${uploadProgress?.done ?? 0}/${uploadProgress?.total ?? photos.length}) व प्रकाशन...`
                : `Uploading original photos (${uploadProgress?.done ?? 0}/${uploadProgress?.total ?? photos.length}) & publishing...`
              : editingMaterial
                ? isHi
                  ? 'सत्यापित करें व उत्पाद अपडेट करें'
                  : 'Verify & Update Product'
                : isHi
                  ? 'सत्यापित करें व उत्पाद प्रकाशित करें'
                  : 'Verify & Publish Product'}
          </span>
        </button>
      </form>
    </div>
  );
};

interface RentalServiceViewProps {
  settings: RentalSettings;
  onSave: (settings: RentalSettings) => void;
}

export const RentalServiceView: React.FC<RentalServiceViewProps> = ({ settings, onSave }) => {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';
  const [form, setForm] = useState<RentalSettings>(() => ({
    ...settings,
    enabled: Boolean(settings?.enabled),
    fare5Km: Number.isFinite(settings?.fare5Km) ? settings.fare5Km : 0,
    fare10Km: Number.isFinite(settings?.fare10Km) ? settings.fare10Km : 0,
    fare15Km: Number.isFinite(settings?.fare15Km) ? settings.fare15Km : 0,
    baseFee: Number.isFinite(settings?.baseFee) ? settings.baseFee : 0,
    baseKm: Number.isFinite(settings?.baseKm) ? settings.baseKm : 5,
    distanceRatePerKm: Number.isFinite(settings?.distanceRatePerKm) ? settings.distanceRatePerKm : 0,
    minCharge: Number.isFinite(settings?.minCharge) ? settings.minCharge : 0,
    maxCharge: Number.isFinite(settings?.maxCharge) ? settings.maxCharge : 0,
    loadingCharge: Number.isFinite(settings?.loadingCharge) ? settings.loadingCharge : 0,
    unloadingCharge: Number.isFinite(settings?.unloadingCharge) ? settings.unloadingCharge : 0,
    returnCharge: Number.isFinite(settings?.returnCharge) ? settings.returnCharge : 0,
  }));
  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...form,
      baseFee: form.fare5Km,
      baseKm: 5,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2600);
  };

  return (
    <div className="max-w-xl mx-auto">
      <form
        onSubmit={handleSave}
        className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-5"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#EAF3FF] text-[#1565C0] flex items-center justify-center">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                {t('rental.title')}
              </h2>
              <p className="text-xs text-slate-500">
                {t('rental.subtitle')}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-label={t('rental.enableToggle')}
            aria-checked={form.enabled}
            onClick={() => setForm({ ...form, enabled: !form.enabled })}
            className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer ${
              form.enabled ? 'bg-[#1565C0]' : 'bg-slate-300'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                form.enabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Distance-Slab Fare Inputs: 5 KM / 10 KM / 15 KM */}
        <div className="space-y-3">
          <h3 className="font-display font-bold text-sm text-slate-900">
            {isHi ? 'दूरी के अनुसार डिलीवरी शुल्क (₹)' : 'Distance-Based Delivery Charge (₹)'}
          </h3>
          <div className="grid grid-cols-3 gap-2.5">
            <label className="block">
              <span className="text-xs font-bold text-slate-700">{t('rental.fare5')}</span>
              <div className="mt-1 flex items-center px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 focus-within:border-[#1565C0]">
                <span className="text-sm font-bold text-slate-500 mr-1">₹</span>
                <input
                  type="number"
                  min={0}
                  value={form.fare5Km}
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value) || 0);
                    setForm({ ...form, fare5Km: val, baseFee: val });
                  }}
                  className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none tabular-nums"
                />
              </div>
            </label>

            <label className="block">
              <span className="text-xs font-bold text-slate-700">{t('rental.fare10')}</span>
              <div className="mt-1 flex items-center px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 focus-within:border-[#1565C0]">
                <span className="text-sm font-bold text-slate-500 mr-1">₹</span>
                <input
                  type="number"
                  min={0}
                  value={form.fare10Km}
                  onChange={(e) =>
                    setForm({ ...form, fare10Km: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none tabular-nums"
                />
              </div>
            </label>

            <label className="block">
              <span className="text-xs font-bold text-slate-700">{t('rental.fare15')}</span>
              <div className="mt-1 flex items-center px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/60 focus-within:border-[#1565C0]">
                <span className="text-sm font-bold text-slate-500 mr-1">₹</span>
                <input
                  type="number"
                  min={0}
                  value={form.fare15Km}
                  onChange={(e) =>
                    setForm({ ...form, fare15Km: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none tabular-nums"
                />
              </div>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2.5 pt-1">
            <label className="block">
              <span className="text-[11px] font-medium text-slate-500">{t('rental.extraPerKm')}</span>
              <div className="mt-1 flex items-center px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50/60">
                <span className="text-xs font-bold text-slate-500 mr-1">₹</span>
                <input
                  type="number"
                  min={0}
                  value={form.distanceRatePerKm}
                  onChange={(e) =>
                    setForm({ ...form, distanceRatePerKm: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full bg-transparent text-xs font-bold text-slate-900 outline-none tabular-nums"
                />
              </div>
            </label>

            <label className="block">
              <span className="text-[11px] font-medium text-slate-500">{t('rental.minCharge')}</span>
              <div className="mt-1 flex items-center px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50/60">
                <span className="text-xs font-bold text-slate-500 mr-1">₹</span>
                <input
                  type="number"
                  min={0}
                  value={form.minCharge}
                  onChange={(e) => setForm({ ...form, minCharge: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full bg-transparent text-xs font-bold text-slate-900 outline-none tabular-nums"
                />
              </div>
            </label>

            <label className="block">
              <span className="text-[11px] font-medium text-slate-500">{t('rental.maxCharge')}</span>
              <div className="mt-1 flex items-center px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50/60">
                <span className="text-xs font-bold text-slate-500 mr-1">₹</span>
                <input
                  type="number"
                  min={0}
                  value={form.maxCharge}
                  onChange={(e) => setForm({ ...form, maxCharge: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full bg-transparent text-xs font-bold text-slate-900 outline-none tabular-nums"
                />
              </div>
            </label>
          </div>
        </div>

        {/* Additional Charges */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <h3 className="font-display font-bold text-sm text-slate-900">
            {isHi ? 'अतिरिक्त शुल्क' : 'Additional Charges'}
          </h3>

          {[
            {
              label: t('rental.loadingCharge'),
              enabledKey: 'loadingChargeEnabled' as const,
              valueKey: 'loadingCharge' as const,
            },
            {
              label: t('rental.unloadingCharge'),
              enabledKey: 'unloadingChargeEnabled' as const,
              valueKey: 'unloadingCharge' as const,
            },
            {
              label: t('rental.returnCharge'),
              enabledKey: 'returnChargeEnabled' as const,
              valueKey: 'returnCharge' as const,
            },
          ].map((row) => (
            <div key={row.enabledKey} className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form[row.enabledKey]}
                  onChange={(e) => setForm({ ...form, [row.enabledKey]: e.target.checked })}
                  className="w-4 h-4 accent-[#1565C0] rounded"
                />
                <span className="text-sm font-medium text-slate-800">{row.label}</span>
              </label>

              <div className="w-28 flex items-center px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/60">
                <span className="text-xs font-bold text-slate-500 mr-1">₹</span>
                <input
                  type="number"
                  min={0}
                  value={form[row.valueKey]}
                  onChange={(e) => setForm({ ...form, [row.valueKey]: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none text-right tabular-nums"
                />
              </div>
            </div>
          ))}
        </div>

        {/* Custom Coverage Area KM Quick Buttons + Input + Slider */}
        <div className="pt-2 border-t border-slate-100 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <span className="font-display font-bold text-sm text-slate-900">{t('rental.coverageKm')}</span>
            <div className="w-28 flex items-center px-3 py-1.5 rounded-xl border border-[#CFE2FF] bg-[#EAF3FF]">
              <input
                type="number"
                min={1}
                max={50}
                value={form.coverageAreaKm}
                onChange={(e) =>
                  setForm({ ...form, coverageAreaKm: Math.max(1, Math.min(50, Number(e.target.value) || 1)) })
                }
                className="w-full bg-transparent text-sm font-bold text-[#1565C0] outline-none tabular-nums"
              />
              <span className="text-xs font-bold text-[#1565C0] ml-1">{t('common.km')}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {[5, 10, 15].map((km) => (
              <button
                key={km}
                type="button"
                onClick={() => setForm({ ...form, coverageAreaKm: km })}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold tabular-nums cursor-pointer ${
                  form.coverageAreaKm === km
                    ? 'bg-[#1565C0] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {km} {t('common.km')}
              </button>
            ))}
          </div>

          <input
            type="range"
            min={1}
            max={25}
            step={1}
            value={Math.min(25, form.coverageAreaKm)}
            onChange={(e) => setForm({ ...form, coverageAreaKm: Number(e.target.value) })}
            className="w-full accent-[#1565C0]"
          />
          <div className="flex justify-between text-[11px] text-slate-400 tabular-nums">
            <span>1 {t('common.km')}</span>
            <span>5 {t('common.km')}</span>
            <span>10 {t('common.km')}</span>
            <span>15 {t('common.km')}</span>
            <span>25 {t('common.km')}</span>
          </div>
        </div>

        {saved && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {t('rental.savedToast', {
                range: form.coverageAreaKm,
                f5: form.fare5Km,
                f10: form.fare10Km,
                f15: form.fare15Km,
              })}
            </span>
          </div>
        )}

        <button
          type="submit"
          className="w-full min-h-[48px] rounded-2xl bg-[#1565C0] hover:bg-[#0D47A1] text-white font-bold text-sm shadow-md shadow-[#1565C0]/20 cursor-pointer"
        >
          {t('rental.saveBtn')}
        </button>
      </form>
    </div>
  );
};
