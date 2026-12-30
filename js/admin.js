/**
 * Administrator Dashboard Controller (admin.html only)
 * ---------------------------------------------------------------------------
 * Handles protected dashboard state, applicant CRUD, Supabase Storage photo
 * uploads/replacements/deletions, status transitions, immutable activity logs,
 * and live Realtime updates + public portal change broadcasts.
 */

(function () {
  const {
    SUPABASE_CONFIG,
    isSupabaseConfigured,
    getSupabaseClient,
    sanitizeSafeUrl,
    formatPortalDate,
    formatPortalDateTime,
    getNameInitials
  } = window.CanadaPortalConfig;

  const {
    signInAdmin,
    getVerifiedSessionAdmin,
    sendPasswordReset,
    signOutAdmin,
    getCurrentAdmin
  } = window.CanadaPortalAuth;

  const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

  const state = {
    activeView: 'dashboard',
    applicants: [],
    logs: [],
    searchQuery: '',
    pendingDeleteApplicant: null,
    photoMarkedForRemoval: false,
    previewObjectUrl: null,
    realtimeChannel: null,
    broadcastChannel: null
  };

  const els = {};

  function cacheElements() {
    // Auth View
    els.authView = document.getElementById('authView');
    els.authConfigNotice = document.getElementById('authConfigNotice');
    els.authErrorBox = document.getElementById('authErrorBox');
    els.authSuccessBox = document.getElementById('authSuccessBox');
    els.loginForm = document.getElementById('adminLoginForm');
    els.loginEmail = document.getElementById('loginEmail');
    els.loginPassword = document.getElementById('loginPassword');
    els.loginSubmitBtn = document.getElementById('loginSubmitBtn');
    els.showResetPasswordBtn = document.getElementById('showResetPasswordBtn');

    els.resetForm = document.getElementById('resetPasswordForm');
    els.resetEmail = document.getElementById('resetEmail');
    els.resetSubmitBtn = document.getElementById('resetSubmitBtn');
    els.backToLoginBtn = document.getElementById('backToLoginBtn');

    // Dashboard Shell
    els.dashboardView = document.getElementById('dashboardView');
    els.sidebar = document.getElementById('adminSidebar');
    els.sidebarBackdrop = document.getElementById('sidebarBackdrop');
    els.sidebarToggleBtn = document.getElementById('sidebarToggleBtn');
    els.sidebarLinks = Array.from(document.querySelectorAll('.sidebar-link'));
    els.sidebarAdminEmail = document.getElementById('sidebarAdminEmail');
    els.logoutBtn = document.getElementById('logoutBtn');
    els.topbarCurrentSection = document.getElementById('topbarCurrentSection');
    els.quickAddApplicantBtn = document.getElementById('quickAddApplicantBtn');
    els.toastContainer = document.getElementById('toastContainer');

    // Panels
    els.panelOverview = document.getElementById('panelOverview');
    els.panelApplicants = document.getElementById('panelApplicants');
    els.panelForm = document.getElementById('panelForm');
    els.panelLogs = document.getElementById('panelLogs');
    els.panelSettings = document.getElementById('panelSettings');

    // Overview
    els.adminRefreshBtn = document.getElementById('adminRefreshBtn');
    els.statTotal = document.getElementById('statTotal');
    els.statConfirmed = document.getElementById('statConfirmed');
    els.statPending = document.getElementById('statPending');
    els.statRejected = document.getElementById('statRejected');
    els.overviewRecentTableWrap = document.getElementById('overviewRecentTableWrap');
    els.overviewLogsWrap = document.getElementById('overviewLogsWrap');
    els.viewAllFromOverviewBtn = document.getElementById('viewAllFromOverviewBtn');
    els.viewLogsFromOverviewBtn = document.getElementById('viewLogsFromOverviewBtn');

    // Applicants List
    els.applicantsPanelTitle = document.getElementById('applicantsPanelTitle');
    els.adminSearchInput = document.getElementById('adminSearchInput');
    els.adminVisibleCount = document.getElementById('adminVisibleCount');
    els.adminApplicantsTableWrap = document.getElementById('adminApplicantsTableWrap');

    // Add/Edit Form
    els.applicantFormTitle = document.getElementById('applicantFormTitle');
    els.applicantForm = document.getElementById('applicantForm');
    els.editingApplicantId = document.getElementById('editingApplicantId');
    els.existingImageUrl = document.getElementById('existingImageUrl');
    els.existingImagePath = document.getElementById('existingImagePath');
    els.fieldFullName = document.getElementById('fieldFullName');
    els.fieldReference = document.getElementById('fieldReference');
    els.fieldAge = document.getElementById('fieldAge');
    els.fieldPassport = document.getElementById('fieldPassport');
    els.fieldPhone = document.getElementById('fieldPhone');
    els.fieldCategory = document.getElementById('fieldCategory');
    els.fieldLocation = document.getElementById('fieldLocation');
    els.fieldStatus = document.getElementById('fieldStatus');
    els.fieldPublished = document.getElementById('fieldPublished');
    els.fieldPhoto = document.getElementById('fieldPhoto');
    els.photoPreviewBox = document.getElementById('photoPreviewBox');
    els.removePhotoBtn = document.getElementById('removePhotoBtn');
    els.formErrorBox = document.getElementById('formErrorBox');
    els.saveApplicantBtn = document.getElementById('saveApplicantBtn');
    els.cancelFormBtn = document.getElementById('cancelFormBtn');
    els.resetFormFieldsBtn = document.getElementById('resetFormFieldsBtn');

    // Logs
    els.refreshLogsBtn = document.getElementById('refreshLogsBtn');
    els.activityLogsTableWrap = document.getElementById('activityLogsTableWrap');

    // Settings
    els.settingsAdminEmail = document.getElementById('settingsAdminEmail');
    els.settingsAdminRole = document.getElementById('settingsAdminRole');
    els.settingsAdminId = document.getElementById('settingsAdminId');
    els.settingsSupabaseUrl = document.getElementById('settingsSupabaseUrl');
    els.settingsResetPasswordBtn = document.getElementById('settingsResetPasswordBtn');

    // Delete Modal
    els.deleteModalBackdrop = document.getElementById('deleteModalBackdrop');
    els.deleteModalMessage = document.getElementById('deleteModalMessage');
    els.closeDeleteModalBtn = document.getElementById('closeDeleteModalBtn');
    els.cancelDeleteBtn = document.getElementById('cancelDeleteBtn');
    els.confirmDeleteBtn = document.getElementById('confirmDeleteBtn');
  }

  /* ------------------------------------------------------------------------
     Notifications & Helpers
     ------------------------------------------------------------------------ */
  function showToast(message, type) {
    const toast = document.createElement('div');
    toast.className = `toast is-${type || 'info'}`;
    toast.setAttribute('role', 'status');
    toast.textContent = message;
    els.toastContainer.appendChild(toast);
    window.setTimeout(() => {
      toast.remove();
    }, 4000);
  }

  function showAuthAlert(type, message) {
    els.authErrorBox.hidden = true;
    els.authSuccessBox.hidden = true;
    const box = type === 'error' ? els.authErrorBox : els.authSuccessBox;
    box.textContent = message;
    box.hidden = false;
  }

  function clearAuthAlerts() {
    els.authErrorBox.hidden = true;
    els.authSuccessBox.hidden = true;
    els.authErrorBox.textContent = '';
    els.authSuccessBox.textContent = '';
  }

  function displayText(value) {
    if (value === null || value === undefined || String(value).trim() === '') {
      return 'Not yet provided';
    }
    return String(value).trim();
  }

  function createAvatarEl(applicant) {
    const safeUrl = sanitizeSafeUrl(applicant.profile_image_url);
    const fallback = document.createElement('div');
    fallback.className = 'table-avatar-fallback';
    fallback.setAttribute('aria-hidden', 'true');
    fallback.textContent = getNameInitials(applicant.full_name);

    if (!safeUrl) return fallback;

    const img = document.createElement('img');
    img.src = safeUrl;
    img.alt = '';
    img.className = 'table-avatar';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => img.replaceWith(fallback));
    return img;
  }

  function statusLabel(status) {
    if (status === 'confirmed') return 'Confirmed';
    if (status === 'rejected') return 'Rejected';
    return 'Pending';
  }

  function closeMobileSidebar() {
    els.sidebar.classList.remove('is-open');
    els.sidebarBackdrop.hidden = true;
  }

  /* ------------------------------------------------------------------------
     Activity Logs & Public Portal Broadcast
     ------------------------------------------------------------------------ */
  async function writeActivityLog(action, applicantId, applicantName, details) {
    const client = getSupabaseClient();
    const admin = getCurrentAdmin();
    if (!client || !admin) return;

    try {
      await client.from('activity_logs').insert({
        admin_id: admin.id,
        action,
        applicant_id: applicantId || null,
        applicant_name: applicantName || null,
        details: details || null
      });
    } catch (err) {
      console.warn('Could not record activity log:', err);
    }
  }

  async function broadcastPublicRefresh() {
    const client = getSupabaseClient();
    if (!client) return;

    try {
      if (!state.broadcastChannel) {
        state.broadcastChannel = client.channel(SUPABASE_CONFIG.REALTIME_CHANNEL);
        await new Promise((resolve) => {
          state.broadcastChannel.subscribe((status) => {
            if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              resolve();
            }
          });
        });
      }

      await state.broadcastChannel.send({
        type: 'broadcast',
        event: 'records_changed',
        payload: { updatedAt: new Date().toISOString() }
      });
    } catch (err) {
      console.warn('Broadcast notification skipped:', err);
    }
  }

  /* ------------------------------------------------------------------------
     Supabase Storage Helpers (applicant-photos bucket)
     ------------------------------------------------------------------------ */
  function validatePhotoFile(file) {
    if (!file) return null;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      return 'Invalid image type. Please upload a JPEG, PNG, or WebP photograph.';
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return 'Photograph exceeds the 5 MB file size limit.';
    }
    return null;
  }

  async function uploadApplicantPhoto(file, referenceNumber) {
    const client = getSupabaseClient();
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const safeRef = String(referenceNumber || 'applicant')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-');
    const filePath = `${safeRef}-${Date.now()}.${ext}`;

    const { error: uploadError } = await client.storage
      .from(SUPABASE_CONFIG.STORAGE_BUCKET)
      .upload(filePath, file, {
        cacheControl: '3600',
        contentType: file.type,
        upsert: false
      });

    if (uploadError) {
      throw uploadError;
    }

    const { data: urlData } = client.storage
      .from(SUPABASE_CONFIG.STORAGE_BUCKET)
      .getPublicUrl(filePath);

    return {
      path: filePath,
      publicUrl: urlData ? urlData.publicUrl : null
    };
  }

  async function deleteStoredPhoto(filePath) {
    if (!filePath) return;
    const client = getSupabaseClient();
    if (!client) return;

    try {
      await client.storage.from(SUPABASE_CONFIG.STORAGE_BUCKET).remove([filePath]);
    } catch (err) {
      console.warn('Failed to remove old photo from storage:', err);
    }
  }

  /* ------------------------------------------------------------------------
     Data Fetching
     ------------------------------------------------------------------------ */
  async function loadDashboardData() {
    const client = getSupabaseClient();
    if (!client) return;

    try {
      const [applicantsRes, logsRes] = await Promise.all([
        client.from('applicants').select('*').order('updated_at', { ascending: false }),
        client.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(100)
      ]);

      if (applicantsRes.error) throw applicantsRes.error;
      if (logsRes.error) throw logsRes.error;

      state.applicants = Array.isArray(applicantsRes.data) ? applicantsRes.data : [];
      state.logs = Array.isArray(logsRes.data) ? logsRes.data : [];

      renderStats();
      renderOverviewTables();
      renderApplicantsTable();
      renderActivityLogsTable();
    } catch (err) {
      console.error('Failed to load admin data:', err);
      showToast(`Failed to load records: ${err.message || 'Unknown error'}`, 'error');
    }
  }

  function renderStats() {
    const total = state.applicants.length;
    const confirmed = state.applicants.filter((r) => r.status === 'confirmed').length;
    const pending = state.applicants.filter((r) => r.status === 'pending').length;
    const rejected = state.applicants.filter((r) => r.status === 'rejected').length;

    els.statTotal.textContent = String(total);
    els.statConfirmed.textContent = String(confirmed);
    els.statPending.textContent = String(pending);
    els.statRejected.textContent = String(rejected);
  }

  function createApplicantsTableElement(rows, compactMode) {
    if (rows.length === 0) {
      const msg = document.createElement('div');
      msg.className = 'empty-table-msg';
      msg.textContent = 'No applicant records found for this view.';
      return msg;
    }

    const table = document.createElement('table');
    table.className = 'data-table';

    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    const headers = compactMode
      ? ['Applicant', 'Reference', 'Status', 'Updated']
      : ['Applicant', 'Reference', 'Private Contact', 'Passport', 'Category', 'Status', 'Visibility', 'Actions'];

    headers.forEach((h) => {
      const th = document.createElement('th');
      th.textContent = h;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');

    rows.forEach((applicant) => {
      const tr = document.createElement('tr');

      // Applicant cell
      const tdName = document.createElement('td');
      const nameWrap = document.createElement('div');
      nameWrap.className = 'applicant-cell';
      nameWrap.appendChild(createAvatarEl(applicant));

      const textWrap = document.createElement('div');
      const nameEl = document.createElement('div');
      nameEl.className = 'cell-name';
      nameEl.textContent = displayText(applicant.full_name);

      const subEl = document.createElement('div');
      subEl.className = 'cell-sub';
      subEl.textContent =
        applicant.age !== null && applicant.age !== undefined
          ? `Age ${applicant.age} · ${applicant.location || 'Canada'}`
          : applicant.location || 'Canada';

      textWrap.appendChild(nameEl);
      textWrap.appendChild(subEl);
      nameWrap.appendChild(textWrap);
      tdName.appendChild(nameWrap);
      tr.appendChild(tdName);

      // Reference number
      const tdRef = document.createElement('td');
      tdRef.className = 'mono-value';
      tdRef.textContent = displayText(applicant.reference_number);
      tr.appendChild(tdRef);

      if (compactMode) {
        const tdStatus = document.createElement('td');
        const badge = document.createElement('span');
        badge.className = `status-badge status-${applicant.status || 'pending'}`;
        badge.textContent = statusLabel(applicant.status);
        tdStatus.appendChild(badge);
        tr.appendChild(tdStatus);

        const tdUpdated = document.createElement('td');
        tdUpdated.className = 'tabular-num';
        tdUpdated.textContent = formatPortalDate(applicant.updated_at);
        tr.appendChild(tdUpdated);
      } else {
        // Private phone number (admin only)
        const tdPhone = document.createElement('td');
        tdPhone.className = 'tabular-num';
        tdPhone.textContent = displayText(applicant.phone_number);
        tr.appendChild(tdPhone);

        // Full passport number (admin only)
        const tdPassport = document.createElement('td');
        tdPassport.className = 'mono-value';
        tdPassport.textContent = displayText(applicant.passport_number);
        tr.appendChild(tdPassport);

        // Category
        const tdCategory = document.createElement('td');
        tdCategory.textContent = displayText(applicant.application_category);
        tr.appendChild(tdCategory);

        // Inline Status Manager dropdown
        const tdStatus = document.createElement('td');
        const select = document.createElement('select');
        select.className = `status-select is-${applicant.status || 'pending'}`;
        select.setAttribute('aria-label', `Change status for ${applicant.full_name}`);
        ['confirmed', 'pending', 'rejected'].forEach((optValue) => {
          const opt = document.createElement('option');
          opt.value = optValue;
          opt.textContent = statusLabel(optValue);
          opt.selected = applicant.status === optValue;
          select.appendChild(opt);
        });
        select.addEventListener('change', async (e) => {
          const nextStatus = e.target.value;
          await handleQuickStatusChange(applicant, nextStatus, select);
        });
        tdStatus.appendChild(select);
        tr.appendChild(tdStatus);

        // Published status
        const tdPub = document.createElement('td');
        tdPub.textContent = applicant.is_published ? 'Published' : 'Hidden';
        tr.appendChild(tdPub);

        // Edit / Delete actions
        const tdActions = document.createElement('td');
        const actionsWrap = document.createElement('div');
        actionsWrap.className = 'row-actions';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'action-btn';
        editBtn.textContent = 'Edit';
        editBtn.addEventListener('click', () => openEditApplicantForm(applicant));

        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'action-btn action-btn-danger';
        deleteBtn.textContent = 'Delete';
        deleteBtn.addEventListener('click', () => openDeleteModal(applicant));

        actionsWrap.appendChild(editBtn);
        actionsWrap.appendChild(deleteBtn);
        tdActions.appendChild(actionsWrap);
        tr.appendChild(tdActions);
      }

      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    return table;
  }

  function createLogsTableElement(rows) {
    if (rows.length === 0) {
      const msg = document.createElement('div');
      msg.className = 'empty-table-msg';
      msg.textContent = 'No administrator activity has been logged yet.';
      return msg;
    }

    const table = document.createElement('table');
    table.className = 'data-table';

    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    ['Action', 'Applicant', 'Details', 'Timestamp'].forEach((h) => {
      const th = document.createElement('th');
      th.textContent = h;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    rows.forEach((log) => {
      const tr = document.createElement('tr');

      const tdAction = document.createElement('td');
      tdAction.className = 'cell-name';
      tdAction.textContent = displayText(log.action);

      const tdApplicant = document.createElement('td');
      tdApplicant.textContent = displayText(log.applicant_name);

      const tdDetails = document.createElement('td');
      tdDetails.textContent = displayText(log.details);

      const tdTime = document.createElement('td');
      tdTime.className = 'tabular-num';
      tdTime.textContent = formatPortalDateTime(log.created_at);

      tr.appendChild(tdAction);
      tr.appendChild(tdApplicant);
      tr.appendChild(tdDetails);
      tr.appendChild(tdTime);
      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    return table;
  }

  function renderOverviewTables() {
    els.overviewRecentTableWrap.textContent = '';
    els.overviewRecentTableWrap.appendChild(
      createApplicantsTableElement(state.applicants.slice(0, 5), true)
    );

    els.overviewLogsWrap.textContent = '';
    els.overviewLogsWrap.appendChild(createLogsTableElement(state.logs.slice(0, 5)));
  }

  function getFilteredApplicantsForActiveView() {
    let base = state.applicants;
    if (['confirmed', 'pending', 'rejected'].includes(state.activeView)) {
      base = base.filter((a) => a.status === state.activeView);
    }

    const q = state.searchQuery.trim().toLowerCase();
    if (!q) return base;

    return base.filter((a) => {
      return (
        String(a.full_name || '').toLowerCase().includes(q) ||
        String(a.reference_number || '').toLowerCase().includes(q) ||
        String(a.passport_number || '').toLowerCase().includes(q) ||
        String(a.application_category || '').toLowerCase().includes(q)
      );
    });
  }

  function renderApplicantsTable() {
    const titles = {
      all: 'All Applicants',
      confirmed: 'Confirmed Applicants',
      pending: 'Pending Applicants',
      rejected: 'Rejected Applicants'
    };
    if (titles[state.activeView]) {
      els.applicantsPanelTitle.textContent = titles[state.activeView];
    }

    const rows = getFilteredApplicantsForActiveView();
    els.adminVisibleCount.textContent = String(rows.length);
    els.adminApplicantsTableWrap.textContent = '';
    els.adminApplicantsTableWrap.appendChild(createApplicantsTableElement(rows, false));
  }

  function renderActivityLogsTable() {
    els.activityLogsTableWrap.textContent = '';
    els.activityLogsTableWrap.appendChild(createLogsTableElement(state.logs));
  }

  /* ------------------------------------------------------------------------
     View Navigation
     ------------------------------------------------------------------------ */
  function switchView(viewName) {
    state.activeView = viewName;
    closeMobileSidebar();

    els.sidebarLinks.forEach((link) => {
      link.classList.toggle('active', link.dataset.view === viewName);
    });

    const sectionLabels = {
      dashboard: 'Dashboard',
      all: 'All Applicants',
      add: 'Add Applicant',
      confirmed: 'Confirmed',
      pending: 'Pending',
      rejected: 'Rejected',
      logs: 'Activity Logs',
      settings: 'Settings'
    };
    els.topbarCurrentSection.textContent = sectionLabels[viewName] || 'Dashboard';

    els.panelOverview.hidden = viewName !== 'dashboard';
    els.panelApplicants.hidden = !['all', 'confirmed', 'pending', 'rejected'].includes(viewName);
    els.panelForm.hidden = viewName !== 'add';
    els.panelLogs.hidden = viewName !== 'logs';
    els.panelSettings.hidden = viewName !== 'settings';

    if (viewName === 'add' && !els.editingApplicantId.value) {
      resetApplicantForm();
    }

    if (['all', 'confirmed', 'pending', 'rejected'].includes(viewName)) {
      renderApplicantsTable();
    }
  }

  /* ------------------------------------------------------------------------
     Add / Edit Form Handling
     ------------------------------------------------------------------------ */
  function revokePreviewObjectUrl() {
    if (state.previewObjectUrl) {
      URL.revokeObjectURL(state.previewObjectUrl);
      state.previewObjectUrl = null;
    }
  }

  function updatePhotoPreview(urlOrNull) {
    els.photoPreviewBox.textContent = '';
    const safeUrl = sanitizeSafeUrl(urlOrNull) || (state.previewObjectUrl ? state.previewObjectUrl : null);

    if (!safeUrl) {
      const placeholder = document.createElement('span');
      placeholder.className = 'photo-placeholder-text';
      placeholder.textContent = 'No photo';
      els.photoPreviewBox.appendChild(placeholder);
      els.removePhotoBtn.hidden = true;
      return;
    }

    const img = document.createElement('img');
    img.src = safeUrl;
    img.alt = 'Selected applicant preview';
    img.referrerPolicy = 'no-referrer';
    els.photoPreviewBox.appendChild(img);
    els.removePhotoBtn.hidden = false;
  }

  function resetApplicantForm() {
    revokePreviewObjectUrl();
    els.applicantForm.reset();
    els.editingApplicantId.value = '';
    els.existingImageUrl.value = '';
    els.existingImagePath.value = '';
    els.fieldLocation.value = 'Canada';
    els.fieldStatus.value = 'pending';
    els.fieldPublished.checked = true;
    els.applicantFormTitle.textContent = 'Add New Applicant';
    els.saveApplicantBtn.textContent = 'SAVE APPLICANT';
    els.formErrorBox.hidden = true;
    els.formErrorBox.textContent = '';
    state.photoMarkedForRemoval = false;
    updatePhotoPreview(null);
  }

  function openEditApplicantForm(applicant) {
    resetApplicantForm();
    els.editingApplicantId.value = applicant.id;
    els.existingImageUrl.value = applicant.profile_image_url || '';
    els.existingImagePath.value = applicant.profile_image_path || '';

    els.fieldFullName.value = applicant.full_name || '';
    els.fieldReference.value = applicant.reference_number || '';
    els.fieldAge.value = applicant.age !== null && applicant.age !== undefined ? String(applicant.age) : '';
    els.fieldPassport.value = applicant.passport_number || '';
    els.fieldPhone.value = applicant.phone_number || '';
    els.fieldCategory.value = applicant.application_category || '';
    els.fieldLocation.value = applicant.location || 'Canada';
    els.fieldStatus.value = applicant.status || 'pending';
    els.fieldPublished.checked = Boolean(applicant.is_published);

    els.applicantFormTitle.textContent = `Edit Applicant — ${applicant.full_name}`;
    els.saveApplicantBtn.textContent = 'UPDATE APPLICANT';
    updatePhotoPreview(applicant.profile_image_url || null);

    switchView('add');
  }

  async function handleSaveApplicant(event) {
    event.preventDefault();
    els.formErrorBox.hidden = true;

    const fullName = els.fieldFullName.value.trim();
    const referenceNumber = els.fieldReference.value.trim();
    const ageRaw = els.fieldAge.value.trim();
    const passportNumber = els.fieldPassport.value.trim();
    const phoneNumber = els.fieldPhone.value.trim();
    const applicationCategory = els.fieldCategory.value.trim();
    const location = els.fieldLocation.value.trim() || 'Canada';
    const status = els.fieldStatus.value;
    const isPublished = els.fieldPublished.checked;
    const editingId = els.editingApplicantId.value;
    const oldImagePath = els.existingImagePath.value;
    const selectedFile = els.fieldPhoto.files && els.fieldPhoto.files[0] ? els.fieldPhoto.files[0] : null;

    // Validate required fields
    if (fullName.length < 2) {
      els.formErrorBox.textContent = 'Full name is required (at least 2 characters).';
      els.formErrorBox.hidden = false;
      els.fieldFullName.focus();
      return;
    }

    if (referenceNumber.length < 3) {
      els.formErrorBox.textContent = 'Reference number is required (at least 3 characters).';
      els.formErrorBox.hidden = false;
      els.fieldReference.focus();
      return;
    }

    let age = null;
    if (ageRaw !== '') {
      const parsedAge = Number.parseInt(ageRaw, 10);
      if (Number.isNaN(parsedAge) || parsedAge < 0 || parsedAge > 125) {
        els.formErrorBox.textContent = 'Age must be a valid number between 0 and 125.';
        els.formErrorBox.hidden = false;
        els.fieldAge.focus();
        return;
      }
      age = parsedAge;
    }

    if (!['confirmed', 'pending', 'rejected'].includes(status)) {
      els.formErrorBox.textContent = 'Please select a valid application status.';
      els.formErrorBox.hidden = false;
      return;
    }

    if (selectedFile) {
      const fileError = validatePhotoFile(selectedFile);
      if (fileError) {
        els.formErrorBox.textContent = fileError;
        els.formErrorBox.hidden = false;
        return;
      }
    }

    const client = getSupabaseClient();
    if (!client) return;

    els.saveApplicantBtn.disabled = true;
    els.saveApplicantBtn.textContent = editingId ? 'UPDATING…' : 'SAVING…';

    try {
      let profileImageUrl = state.photoMarkedForRemoval ? null : (els.existingImageUrl.value || null);
      let profileImagePath = state.photoMarkedForRemoval ? null : (oldImagePath || null);
      let newlyUploadedPath = null;

      if (selectedFile) {
        const uploaded = await uploadApplicantPhoto(selectedFile, referenceNumber);
        profileImageUrl = uploaded.publicUrl;
        profileImagePath = uploaded.path;
        newlyUploadedPath = uploaded.path;
      }

      const payload = {
        full_name: fullName,
        reference_number: referenceNumber,
        age,
        passport_number: passportNumber || null,
        phone_number: phoneNumber || null,
        application_category: applicationCategory || null,
        location,
        status,
        is_published: isPublished,
        profile_image_url: profileImageUrl,
        profile_image_path: profileImagePath
      };

      if (editingId) {
        const { data, error } = await client
          .from('applicants')
          .update(payload)
          .eq('id', editingId)
          .select()
          .single();

        if (error) {
          if (newlyUploadedPath) await deleteStoredPhoto(newlyUploadedPath);
          throw error;
        }

        // Remove superseded image from storage after DB update succeeds
        if (oldImagePath && (newlyUploadedPath || state.photoMarkedForRemoval)) {
          await deleteStoredPhoto(oldImagePath);
        }

        await writeActivityLog(
          'Updated applicant record',
          data.id,
          data.full_name,
          `Updated details (Ref: ${data.reference_number}, Status: ${statusLabel(data.status)})`
        );
        showToast(`Updated ${data.full_name} successfully.`, 'success');
      } else {
        const { data, error } = await client
          .from('applicants')
          .insert(payload)
          .select()
          .single();

        if (error) {
          if (newlyUploadedPath) await deleteStoredPhoto(newlyUploadedPath);
          throw error;
        }

        await writeActivityLog(
          'Created applicant record',
          data.id,
          data.full_name,
          `Added record (Ref: ${data.reference_number}, Status: ${statusLabel(data.status)})`
        );
        showToast(`Saved ${data.full_name} successfully.`, 'success');
      }

      await broadcastPublicRefresh();
      await loadDashboardData();
      resetApplicantForm();
      switchView('all');
    } catch (err) {
      console.error('Failed to save applicant:', err);
      const message =
        err && err.code === '23505'
          ? 'An applicant with that reference number already exists.'
          : err && err.message
            ? err.message
            : 'Unable to save applicant record.';
      els.formErrorBox.textContent = message;
      els.formErrorBox.hidden = false;
    } finally {
      els.saveApplicantBtn.disabled = false;
      els.saveApplicantBtn.textContent = els.editingApplicantId.value ? 'UPDATE APPLICANT' : 'SAVE APPLICANT';
    }
  }

  /* ------------------------------------------------------------------------
     Quick Status Transitions
     ------------------------------------------------------------------------ */
  async function handleQuickStatusChange(applicant, nextStatus, selectEl) {
    const previousStatus = applicant.status;
    if (previousStatus === nextStatus) return;

    const client = getSupabaseClient();
    if (!client) return;

    selectEl.disabled = true;

    try {
      const { error } = await client
        .from('applicants')
        .update({ status: nextStatus })
        .eq('id', applicant.id);

      if (error) throw error;

      await writeActivityLog(
        'Changed status',
        applicant.id,
        applicant.full_name,
        `${statusLabel(previousStatus)} → ${statusLabel(nextStatus)}`
      );

      showToast(
        `${applicant.full_name} updated to ${statusLabel(nextStatus)}.`,
        'success'
      );

      await broadcastPublicRefresh();
      await loadDashboardData();
    } catch (err) {
      console.error('Status update failed:', err);
      selectEl.value = previousStatus;
      showToast(`Status update failed: ${err.message || 'Unknown error'}`, 'error');
    } finally {
      selectEl.disabled = false;
    }
  }

  /* ------------------------------------------------------------------------
     Delete Confirmation Modal
     ------------------------------------------------------------------------ */
  function openDeleteModal(applicant) {
    state.pendingDeleteApplicant = applicant;
    els.deleteModalMessage.textContent = `Are you sure you want to permanently delete "${applicant.full_name}" (Ref: ${applicant.reference_number}) and any associated stored photograph? This action cannot be undone.`;
    els.deleteModalBackdrop.hidden = false;
    els.cancelDeleteBtn.focus();
  }

  function closeDeleteModal() {
    state.pendingDeleteApplicant = null;
    els.deleteModalBackdrop.hidden = true;
  }

  async function confirmDeleteApplicant() {
    const target = state.pendingDeleteApplicant;
    if (!target) return;

    const client = getSupabaseClient();
    if (!client) return;

    els.confirmDeleteBtn.disabled = true;
    els.confirmDeleteBtn.textContent = 'Deleting…';

    try {
      // Write log before deleting record so applicant_id can link (ON DELETE SET NULL keeps log)
      await writeActivityLog(
        'Deleted applicant record',
        target.id,
        target.full_name,
        `Deleted Ref: ${target.reference_number} (Previous status: ${statusLabel(target.status)})`
      );

      const { error } = await client.from('applicants').delete().eq('id', target.id);
      if (error) throw error;

      if (target.profile_image_path) {
        await deleteStoredPhoto(target.profile_image_path);
      }

      closeDeleteModal();
      showToast(`Deleted ${target.full_name}.`, 'success');
      await broadcastPublicRefresh();
      await loadDashboardData();
    } catch (err) {
      console.error('Delete failed:', err);
      showToast(`Could not delete record: ${err.message || 'Unknown error'}`, 'error');
    } finally {
      els.confirmDeleteBtn.disabled = false;
      els.confirmDeleteBtn.textContent = 'Delete Permanently';
    }
  }

  /* ------------------------------------------------------------------------
     Auth & Dashboard View Switching
     ------------------------------------------------------------------------ */
  function subscribeAdminRealtime() {
    const client = getSupabaseClient();
    if (!client || state.realtimeChannel) return;

    state.realtimeChannel = client
      .channel('admin-applicants-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'applicants' },
        () => {
          loadDashboardData();
        }
      )
      .subscribe();
  }

  async function enterDashboard(admin) {
    els.authView.hidden = true;
    els.dashboardView.hidden = false;

    els.sidebarAdminEmail.textContent = admin.email;
    els.settingsAdminEmail.textContent = admin.email;
    els.settingsAdminRole.textContent = admin.role;
    els.settingsAdminId.textContent = admin.id;
    els.settingsSupabaseUrl.textContent = SUPABASE_CONFIG.SUPABASE_URL;

    switchView('dashboard');
    await loadDashboardData();
    subscribeAdminRealtime();
  }

  function enterAuthView() {
    els.dashboardView.hidden = true;
    els.authView.hidden = false;
    state.applicants = [];
    state.logs = [];
    if (state.realtimeChannel) {
      const client = getSupabaseClient();
      if (client) client.removeChannel(state.realtimeChannel);
      state.realtimeChannel = null;
    }
  }

  /* ------------------------------------------------------------------------
     Event Binding
     ------------------------------------------------------------------------ */
  function bindEvents() {
    // Login
    els.loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearAuthAlerts();
      if (!isSupabaseConfigured()) {
        showAuthAlert('error', 'Configure SUPABASE_URL and SUPABASE_ANON_KEY in js/supabase-config.js first.');
        return;
      }

      els.loginSubmitBtn.disabled = true;
      els.loginSubmitBtn.textContent = 'SIGNING IN…';
      try {
        const admin = await signInAdmin(els.loginEmail.value, els.loginPassword.value);
        els.loginPassword.value = '';
        await enterDashboard(admin);
      } catch (err) {
        showAuthAlert('error', err && err.message ? err.message : 'Unable to sign in.');
      } finally {
        els.loginSubmitBtn.disabled = false;
        els.loginSubmitBtn.textContent = 'LOGIN';
      }
    });

    // Switch to Password Reset
    els.showResetPasswordBtn.addEventListener('click', () => {
      clearAuthAlerts();
      els.resetEmail.value = els.loginEmail.value;
      els.loginForm.hidden = true;
      els.resetForm.hidden = false;
      els.resetEmail.focus();
    });

    els.backToLoginBtn.addEventListener('click', () => {
      clearAuthAlerts();
      els.resetForm.hidden = true;
      els.loginForm.hidden = false;
      els.loginEmail.focus();
    });

    els.resetForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearAuthAlerts();
      els.resetSubmitBtn.disabled = true;
      els.resetSubmitBtn.textContent = 'Sending…';
      try {
        await sendPasswordReset(els.resetEmail.value);
        showAuthAlert(
          'success',
          'If an authorized administrator account matches that email, a password reset link has been sent.'
        );
      } catch (err) {
        showAuthAlert('error', err && err.message ? err.message : 'Could not send reset email.');
      } finally {
        els.resetSubmitBtn.disabled = false;
        els.resetSubmitBtn.textContent = 'Send Reset Link';
      }
    });

    // Logout
    els.logoutBtn.addEventListener('click', async () => {
      await signOutAdmin();
      clearAuthAlerts();
      enterAuthView();
      showAuthAlert('success', 'You have been signed out securely.');
    });

    // Sidebar navigation
    els.sidebarLinks.forEach((link) => {
      link.addEventListener('click', () => {
        const view = link.dataset.view;
        if (view === 'add') {
          resetApplicantForm();
        }
        switchView(view);
      });
    });

    els.sidebarToggleBtn.addEventListener('click', () => {
      const opening = !els.sidebar.classList.contains('is-open');
      els.sidebar.classList.toggle('is-open', opening);
      els.sidebarBackdrop.hidden = !opening;
    });
    els.sidebarBackdrop.addEventListener('click', closeMobileSidebar);

    els.quickAddApplicantBtn.addEventListener('click', () => {
      resetApplicantForm();
      switchView('add');
    });

    els.viewAllFromOverviewBtn.addEventListener('click', () => switchView('all'));
    els.viewLogsFromOverviewBtn.addEventListener('click', () => switchView('logs'));
    els.adminRefreshBtn.addEventListener('click', () => loadDashboardData());
    els.refreshLogsBtn.addEventListener('click', () => loadDashboardData());

    // Search
    els.adminSearchInput.addEventListener('input', (event) => {
      state.searchQuery = event.target.value;
      renderApplicantsTable();
    });

    // Applicant Form
    els.applicantForm.addEventListener('submit', handleSaveApplicant);
    els.cancelFormBtn.addEventListener('click', () => {
      resetApplicantForm();
      switchView('all');
    });
    els.resetFormFieldsBtn.addEventListener('click', () => resetApplicantForm());

    els.fieldPhoto.addEventListener('change', (event) => {
      revokePreviewObjectUrl();
      const file = event.target.files && event.target.files[0];
      if (!file) {
        updatePhotoPreview(state.photoMarkedForRemoval ? null : els.existingImageUrl.value);
        return;
      }
      const err = validatePhotoFile(file);
      if (err) {
        els.formErrorBox.textContent = err;
        els.formErrorBox.hidden = false;
        els.fieldPhoto.value = '';
        return;
      }
      els.formErrorBox.hidden = true;
      state.photoMarkedForRemoval = false;
      state.previewObjectUrl = URL.createObjectURL(file);
      updatePhotoPreview(null);
    });

    els.removePhotoBtn.addEventListener('click', () => {
      revokePreviewObjectUrl();
      els.fieldPhoto.value = '';
      state.photoMarkedForRemoval = true;
      updatePhotoPreview(null);
    });

    // Settings password reset button
    els.settingsResetPasswordBtn.addEventListener('click', async () => {
      const admin = getCurrentAdmin();
      if (!admin) return;
      try {
        await sendPasswordReset(admin.email);
        showToast('Password reset link sent to your email address.', 'success');
      } catch (err) {
        showToast(err && err.message ? err.message : 'Unable to send reset email.', 'error');
      }
    });

    // Delete modal
    els.closeDeleteModalBtn.addEventListener('click', closeDeleteModal);
    els.cancelDeleteBtn.addEventListener('click', closeDeleteModal);
    els.confirmDeleteBtn.addEventListener('click', confirmDeleteApplicant);
    els.deleteModalBackdrop.addEventListener('click', (event) => {
      if (event.target === els.deleteModalBackdrop) closeDeleteModal();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !els.deleteModalBackdrop.hidden) {
        closeDeleteModal();
      }
    });
  }

  async function init() {
    cacheElements();
    bindEvents();

    if (!isSupabaseConfigured()) {
      els.authConfigNotice.hidden = false;
      enterAuthView();
      return;
    }

    const admin = await getVerifiedSessionAdmin();
    if (admin) {
      await enterDashboard(admin);
    } else {
      enterAuthView();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
