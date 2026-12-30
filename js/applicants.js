/**
 * Public Application Status Records Module
 * ---------------------------------------------------------------------------
 * Fetches published demonstration records from Supabase using the safe RPC
 * function `get_public_applicants()`, which enforces masking of passport
 * numbers and guarantees raw phone numbers never leave the database.
 *
 * ZERO hardcoded applicant records are stored in frontend code.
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

  const state = {
    allRecords: [],
    activeFilter: 'all',
    searchQuery: '',
    isLoading: false,
    realtimeChannel: null,
    lastFocusedRow: null
  };

  const els = {};

  function cacheElements() {
    els.searchInput = document.getElementById('applicantSearchInput');
    els.clearSearchBtn = document.getElementById('clearSearchBtn');
    els.filterTabs = Array.from(document.querySelectorAll('.filter-tab'));
    els.refreshBtn = document.getElementById('refreshPublicRecordsBtn');
    els.resetFiltersBtn = document.getElementById('resetFiltersBtn');
    els.stateBanner = document.getElementById('publicRecordsStateBanner');
    els.groupsContainer = document.getElementById('applicantGroupsContainer');
    els.emptySearchState = document.getElementById('emptySearchState');

    els.countAll = document.getElementById('countAll');
    els.countConfirmed = document.getElementById('countConfirmed');
    els.countPending = document.getElementById('countPending');
    els.countRejected = document.getElementById('countRejected');

    els.groupConfirmed = document.getElementById('groupConfirmed');
    els.groupPending = document.getElementById('groupPending');
    els.groupRejected = document.getElementById('groupRejected');

    els.groupCountConfirmed = document.getElementById('groupCountConfirmed');
    els.groupCountPending = document.getElementById('groupCountPending');
    els.groupCountRejected = document.getElementById('groupCountRejected');

    els.listConfirmed = document.getElementById('listConfirmed');
    els.listPending = document.getElementById('listPending');
    els.listRejected = document.getElementById('listRejected');

    // Modal elements
    els.modalBackdrop = document.getElementById('applicantModalBackdrop');
    els.closeModalBtn = document.getElementById('closeApplicantModalBtn');
    els.modalApplicantName = document.getElementById('modalApplicantName');
    els.modalAvatarWrap = document.getElementById('modalAvatarWrap');
    els.modalRefNumber = document.getElementById('modalRefNumber');
    els.modalStatusBadgeWrap = document.getElementById('modalStatusBadgeWrap');

    els.detailFullName = document.getElementById('detailFullName');
    els.detailRefNumber = document.getElementById('detailRefNumber');
    els.detailCategory = document.getElementById('detailCategory');
    els.detailAge = document.getElementById('detailAge');
    els.detailPassport = document.getElementById('detailPassport');
    els.detailPhone = document.getElementById('detailPhone');
    els.detailLocation = document.getElementById('detailLocation');
    els.detailStatus = document.getElementById('detailStatus');
    els.detailSubmissionDate = document.getElementById('detailSubmissionDate');
    els.detailUpdatedAt = document.getElementById('detailUpdatedAt');
  }

  function showBanner(type, title, bodyParts) {
    if (!els.stateBanner) return;
    els.stateBanner.hidden = false;
    els.stateBanner.className = `state-banner is-${type}`;
    els.stateBanner.textContent = '';

    const heading = document.createElement('strong');
    heading.textContent = title;
    els.stateBanner.appendChild(heading);

    const paragraph = document.createElement('span');
    bodyParts.forEach((part) => {
      if (typeof part === 'string') {
        paragraph.appendChild(document.createTextNode(part));
      } else if (part && part.code) {
        const codeEl = document.createElement('code');
        codeEl.textContent = part.code;
        paragraph.appendChild(codeEl);
      }
    });
    els.stateBanner.appendChild(paragraph);
  }

  function hideBanner() {
    if (!els.stateBanner) return;
    els.stateBanner.hidden = true;
    els.stateBanner.textContent = '';
  }

  function displayValue(value) {
    if (value === null || value === undefined || String(value).trim() === '') {
      return 'Not yet provided';
    }
    return String(value).trim();
  }

  function statusLabel(status) {
    const normalized = String(status || '').toLowerCase();
    if (normalized === 'confirmed') return 'Confirmed';
    if (normalized === 'rejected') return 'Rejected';
    return 'Pending';
  }

  function createStatusBadge(status) {
    const normalized = String(status || 'pending').toLowerCase();
    const validStatus = ['confirmed', 'pending', 'rejected'].includes(normalized)
      ? normalized
      : 'pending';
    const badge = document.createElement('span');
    badge.className = `status-badge status-${validStatus}`;
    badge.textContent = statusLabel(validStatus);
    return badge;
  }

  function createAvatarElement(record, classPrefix) {
    const safeUrl = sanitizeSafeUrl(record.profile_image_url);
    const fallback = document.createElement('div');
    fallback.className = `${classPrefix}-fallback`;
    fallback.setAttribute('aria-hidden', 'true');
    fallback.textContent = getNameInitials(record.full_name);

    if (!safeUrl) {
      return fallback;
    }

    const wrapper = document.createDocumentFragment();
    const img = document.createElement('img');
    img.src = safeUrl;
    img.alt = `${displayValue(record.full_name)} portrait`;
    img.className = classPrefix;
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => {
      img.replaceWith(fallback);
    });
    wrapper.appendChild(img);
    return wrapper;
  }

  function renderLoadingSkeletons() {
    const containers = [els.listConfirmed, els.listPending, els.listRejected];
    containers.forEach((container) => {
      container.textContent = '';
      for (let i = 0; i < 2; i++) {
        const row = document.createElement('div');
        row.className = 'skeleton-row';
        row.setAttribute('aria-hidden', 'true');

        const circle = document.createElement('div');
        circle.className = 'skeleton-circle';
        const line1 = document.createElement('div');
        line1.className = 'skeleton-line skeleton-line-lg';
        const line2 = document.createElement('div');
        line2.className = 'skeleton-line skeleton-line-sm';

        row.appendChild(circle);
        row.appendChild(line1);
        row.appendChild(line2);
        container.appendChild(row);
      }
    });
  }

  function createApplicantRow(record) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'applicant-row';
    btn.setAttribute('role', 'listitem');
    btn.setAttribute(
      'aria-label',
      `View details for ${displayValue(record.full_name)}, reference ${displayValue(record.reference_number)}, status ${statusLabel(record.status)}`
    );

    // Left: Circular photo + full name + category
    const left = document.createElement('div');
    left.className = 'row-left';
    left.appendChild(createAvatarElement(record, 'applicant-avatar'));

    const nameWrap = document.createElement('div');
    nameWrap.className = 'row-name-wrap';

    const nameEl = document.createElement('p');
    nameEl.className = 'row-full-name';
    nameEl.textContent = displayValue(record.full_name);

    const catEl = document.createElement('p');
    catEl.className = 'row-category';
    catEl.textContent = displayValue(record.application_category);

    nameWrap.appendChild(nameEl);
    nameWrap.appendChild(catEl);
    left.appendChild(nameWrap);

    // Center: Reference number + status badge
    const center = document.createElement('div');
    center.className = 'row-center';

    const refEl = document.createElement('span');
    refEl.className = 'row-ref-number';
    refEl.textContent = displayValue(record.reference_number);

    center.appendChild(refEl);
    center.appendChild(createStatusBadge(record.status));

    // Right: Arrow icon (→)
    const right = document.createElement('div');
    right.className = 'row-right';
    const arrow = document.createElement('span');
    arrow.className = 'row-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '→';
    right.appendChild(arrow);

    btn.appendChild(left);
    btn.appendChild(center);
    btn.appendChild(right);

    btn.addEventListener('click', () => {
      state.lastFocusedRow = btn;
      openDetailsModal(record);
    });

    return btn;
  }

  function renderRecords() {
    const query = state.searchQuery.trim().toLowerCase();

    const searchMatched = state.allRecords.filter((record) => {
      if (!query) return true;
      const name = String(record.full_name || '').toLowerCase();
      const ref = String(record.reference_number || '').toLowerCase();
      return name.includes(query) || ref.includes(query);
    });

    const confirmedAll = searchMatched.filter((r) => String(r.status).toLowerCase() === 'confirmed');
    const pendingAll = searchMatched.filter((r) => String(r.status).toLowerCase() === 'pending');
    const rejectedAll = searchMatched.filter((r) => String(r.status).toLowerCase() === 'rejected');

    // Update top filter counts (based on all published records)
    els.countAll.textContent = String(state.allRecords.length);
    els.countConfirmed.textContent = String(
      state.allRecords.filter((r) => String(r.status).toLowerCase() === 'confirmed').length
    );
    els.countPending.textContent = String(
      state.allRecords.filter((r) => String(r.status).toLowerCase() === 'pending').length
    );
    els.countRejected.textContent = String(
      state.allRecords.filter((r) => String(r.status).toLowerCase() === 'rejected').length
    );

    const populateGroup = (container, countEl, groupEl, rows, shouldShow, emptyMessage) => {
      container.textContent = '';
      countEl.textContent = String(rows.length);
      groupEl.hidden = !shouldShow;

      if (!shouldShow) return;

      if (rows.length === 0) {
        const emptyRow = document.createElement('div');
        emptyRow.className = 'group-empty-row';
        emptyRow.textContent = emptyMessage;
        container.appendChild(emptyRow);
        return;
      }

      rows.forEach((record) => {
        container.appendChild(createApplicantRow(record));
      });
    };

    const showConfirmed = state.activeFilter === 'all' || state.activeFilter === 'confirmed';
    const showPending = state.activeFilter === 'all' || state.activeFilter === 'pending';
    const showRejected = state.activeFilter === 'all' || state.activeFilter === 'rejected';

    const totalVisibleForFilter =
      (showConfirmed ? confirmedAll.length : 0) +
      (showPending ? pendingAll.length : 0) +
      (showRejected ? rejectedAll.length : 0);

    if (query && totalVisibleForFilter === 0 && state.allRecords.length > 0) {
      els.groupsContainer.hidden = true;
      els.emptySearchState.hidden = false;
      return;
    }

    els.groupsContainer.hidden = false;
    els.emptySearchState.hidden = true;

    const noRecordsSuffix = isSupabaseConfigured()
      ? 'No published records in this category yet.'
      : 'Connect Supabase to display dynamic records in this category.';

    populateGroup(
      els.listConfirmed,
      els.groupCountConfirmed,
      els.groupConfirmed,
      confirmedAll,
      showConfirmed,
      query ? 'No confirmed applicants match your search.' : noRecordsSuffix
    );

    populateGroup(
      els.listPending,
      els.groupCountPending,
      els.groupPending,
      pendingAll,
      showPending,
      query ? 'No pending applicants match your search.' : noRecordsSuffix
    );

    populateGroup(
      els.listRejected,
      els.groupCountRejected,
      els.groupRejected,
      rejectedAll,
      showRejected,
      query ? 'No rejected applicants match your search.' : noRecordsSuffix
    );
  }

  function openDetailsModal(record) {
    els.modalApplicantName.textContent = displayValue(record.full_name);
    els.modalAvatarWrap.textContent = '';
    els.modalAvatarWrap.appendChild(createAvatarElement(record, 'applicant-avatar'));
    els.modalRefNumber.textContent = displayValue(record.reference_number);

    els.modalStatusBadgeWrap.textContent = '';
    els.modalStatusBadgeWrap.appendChild(createStatusBadge(record.status));

    els.detailFullName.textContent = displayValue(record.full_name);
    els.detailRefNumber.textContent = displayValue(record.reference_number);
    els.detailCategory.textContent = displayValue(record.application_category);
    els.detailAge.textContent =
      record.age !== null && record.age !== undefined && record.age !== ''
        ? `${record.age}`
        : 'Not yet provided';
    els.detailPassport.textContent = displayValue(record.masked_passport);
    // Phone number is ALWAYS private on the public site.
    els.detailPhone.textContent = 'Private Information';
    els.detailLocation.textContent = record.location ? String(record.location) : 'Canada';
    els.detailStatus.textContent = statusLabel(record.status);
    els.detailSubmissionDate.textContent = formatPortalDate(record.submission_date);
    els.detailUpdatedAt.textContent = formatPortalDateTime(record.updated_at);

    els.modalBackdrop.hidden = false;
    document.body.style.overflow = 'hidden';
    els.closeModalBtn.focus();
  }

  function closeDetailsModal() {
    if (els.modalBackdrop.hidden) return;
    els.modalBackdrop.hidden = true;
    document.body.style.overflow = '';
    if (state.lastFocusedRow) {
      state.lastFocusedRow.focus();
      state.lastFocusedRow = null;
    }
  }

  async function fetchPublicApplicants() {
    if (!isSupabaseConfigured()) {
      state.allRecords = [];
      showBanner('info', 'Supabase Connection Pending', [
        'To display live applicant demonstration records, configure ',
        { code: 'SUPABASE_URL' },
        ' and ',
        { code: 'SUPABASE_ANON_KEY' },
        ' in ',
        { code: 'js/supabase-config.js' },
        ', then run ',
        { code: 'supabase-schema.sql' },
        ' in your Supabase SQL Editor. No hardcoded applicant records are shown.'
      ]);
      renderRecords();
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      showBanner('error', 'Unable to load Supabase client', [
        'Verify that the Supabase CDN script loaded properly and reload the page.'
      ]);
      renderRecords();
      return;
    }

    state.isLoading = true;
    if (els.refreshBtn) els.refreshBtn.disabled = true;
    hideBanner();
    renderLoadingSkeletons();

    try {
      // Calls the PostgreSQL SECURITY DEFINER RPC function that only exposes
      // published rows with masked passport numbers and private phone redaction.
      const { data, error } = await client.rpc('get_public_applicants');

      if (error) {
        throw error;
      }

      state.allRecords = Array.isArray(data) ? data : [];
      if (state.allRecords.length === 0) {
        showBanner('info', 'No published records yet', [
          'Once an authorized administrator adds and publishes demonstration records, they will appear automatically below.'
        ]);
      }
      renderRecords();
    } catch (err) {
      console.error('Failed to fetch public applicant records:', err);
      state.allRecords = [];
      showBanner('error', 'Could not retrieve records from Supabase', [
        err && err.message
          ? `Details: ${err.message}. `
          : 'Please verify your Supabase URL, anon key, and SQL schema deployment. ',
        'Confirm that ',
        { code: 'get_public_applicants()' },
        ' exists and allows anon execution.'
      ]);
      renderRecords();
    } finally {
      state.isLoading = false;
      if (els.refreshBtn) els.refreshBtn.disabled = false;
    }
  }

  function subscribeToLiveUpdates() {
    if (!isSupabaseConfigured()) return;
    const client = getSupabaseClient();
    if (!client || state.realtimeChannel) return;

    try {
      // Non-sensitive Broadcast channel: admin dashboard notifies public listeners
      // to re-fetch get_public_applicants() after any insert/update/status/delete.
      state.realtimeChannel = client
        .channel(SUPABASE_CONFIG.REALTIME_CHANNEL)
        .on('broadcast', { event: 'records_changed' }, () => {
          fetchPublicApplicants();
        })
        .subscribe();
    } catch (err) {
      console.warn('Realtime subscription unavailable:', err);
    }
  }

  function bindEvents() {
    if (els.searchInput) {
      els.searchInput.addEventListener('input', (event) => {
        state.searchQuery = event.target.value;
        if (els.clearSearchBtn) {
          els.clearSearchBtn.hidden = state.searchQuery.length === 0;
        }
        renderRecords();
      });
    }

    if (els.clearSearchBtn) {
      els.clearSearchBtn.addEventListener('click', () => {
        state.searchQuery = '';
        els.searchInput.value = '';
        els.clearSearchBtn.hidden = true;
        els.searchInput.focus();
        renderRecords();
      });
    }

    els.filterTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const filter = tab.dataset.filter || 'all';
        state.activeFilter = filter;
        els.filterTabs.forEach((t) => {
          const isActive = t === tab;
          t.classList.toggle('active', isActive);
          t.setAttribute('aria-selected', String(isActive));
        });
        renderRecords();
      });
    });

    if (els.resetFiltersBtn) {
      els.resetFiltersBtn.addEventListener('click', () => {
        state.searchQuery = '';
        state.activeFilter = 'all';
        els.searchInput.value = '';
        els.clearSearchBtn.hidden = true;
        els.filterTabs.forEach((t) => {
          const isAll = t.dataset.filter === 'all';
          t.classList.toggle('active', isAll);
          t.setAttribute('aria-selected', String(isAll));
        });
        renderRecords();
      });
    }

    if (els.refreshBtn) {
      els.refreshBtn.addEventListener('click', () => fetchPublicApplicants());
    }

    if (els.closeModalBtn) {
      els.closeModalBtn.addEventListener('click', closeDetailsModal);
    }

    if (els.modalBackdrop) {
      els.modalBackdrop.addEventListener('click', (event) => {
        if (event.target === els.modalBackdrop) {
          closeDetailsModal();
        }
      });
    }

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && els.modalBackdrop && !els.modalBackdrop.hidden) {
        closeDetailsModal();
      }
    });
  }

  function init() {
    cacheElements();
    if (!els.groupsContainer) return;
    bindEvents();
    fetchPublicApplicants();
    subscribeToLiveUpdates();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
