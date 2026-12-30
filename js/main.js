/**
 * Public Portal UI Interaction Module
 * ---------------------------------------------------------------------------
 * Handles mobile navigation toggle, active section highlighting, copyright
 * year, and the Privacy Policy / Terms and Conditions info modal.
 */

(function () {
  const POLICY_COPY = {
    privacy: {
      title: 'Privacy Policy',
      paragraphs: [
        'This Canada Application Status Portal is an independent demonstration platform and is not affiliated with the Government of Canada or any official immigration agency.',
        'All applicant phone numbers are kept strictly private inside the Supabase PostgreSQL database and are blocked from public queries through Row Level Security (RLS) and a restricted read function. Public visitors always see "Private Information."',
        'Passport numbers are masked on the server before being returned to the public website. Complete passport numbers and phone numbers are accessible only to explicitly authorized administrators signed in through Supabase Auth.',
        'Uploaded profile photographs displayed publicly are stored in the applicant-photos bucket and should only include images intentionally approved for demonstration display.'
      ]
    },
    terms: {
      title: 'Terms and Conditions',
      paragraphs: [
        'This website is provided strictly for demonstration, educational, and evaluation purposes. Displayed records, reference numbers, and statuses do not constitute official immigration decisions, approvals, rejections, or legal advice.',
        'Visitors must not submit real sensitive personal identification documents or expect official government processing through this platform.',
        'Unauthorized attempts to access the administrator console, bypass Row Level Security policies, or modify stored data are strictly prohibited.'
      ]
    }
  };

  function initMobileMenu() {
    const toggleBtn = document.getElementById('mobileMenuToggle');
    const nav = document.getElementById('primaryNav');
    if (!toggleBtn || !nav) return;

    toggleBtn.addEventListener('click', () => {
      const isOpen = nav.classList.toggle('is-open');
      toggleBtn.setAttribute('aria-expanded', String(isOpen));
    });

    nav.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        nav.classList.remove('is-open');
        toggleBtn.setAttribute('aria-expanded', 'false');
      });
    });
  }

  function initActiveNavHighlighting() {
    const sections = Array.from(document.querySelectorAll('main section[id]'));
    const navLinks = Array.from(document.querySelectorAll('.primary-nav .nav-link'));
    if (sections.length === 0 || navLinks.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const id = entry.target.getAttribute('id');
          navLinks.forEach((link) => {
            link.classList.toggle('active', link.getAttribute('href') === `#${id}`);
          });
        });
      },
      { rootMargin: '-25% 0px -65% 0px' }
    );

    sections.forEach((section) => observer.observe(section));
  }

  function initPolicyModal() {
    const backdrop = document.getElementById('policyModalBackdrop');
    const titleEl = document.getElementById('policyModalTitle');
    const contentEl = document.getElementById('policyModalContent');
    const closeBtn = document.getElementById('closePolicyModalBtn');
    const privacyBtn = document.getElementById('openPrivacyBtn');
    const termsBtn = document.getElementById('openTermsBtn');

    if (!backdrop || !titleEl || !contentEl || !closeBtn) return;

    let lastTrigger = null;

    const openPolicy = (key, triggerEl) => {
      const data = POLICY_COPY[key];
      if (!data) return;
      lastTrigger = triggerEl;
      titleEl.textContent = data.title;
      contentEl.textContent = '';

      data.paragraphs.forEach((text) => {
        const p = document.createElement('p');
        p.textContent = text;
        contentEl.appendChild(p);
      });

      backdrop.hidden = false;
      document.body.style.overflow = 'hidden';
      closeBtn.focus();
    };

    const closePolicy = () => {
      if (backdrop.hidden) return;
      backdrop.hidden = true;
      document.body.style.overflow = '';
      if (lastTrigger) {
        lastTrigger.focus();
        lastTrigger = null;
      }
    };

    if (privacyBtn) privacyBtn.addEventListener('click', () => openPolicy('privacy', privacyBtn));
    if (termsBtn) termsBtn.addEventListener('click', () => openPolicy('terms', termsBtn));
    closeBtn.addEventListener('click', closePolicy);
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) closePolicy();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !backdrop.hidden) closePolicy();
    });
  }

  function initYear() {
    const yearEl = document.getElementById('currentYear');
    if (yearEl) {
      yearEl.textContent = String(new Date().getFullYear());
    }
  }

  function init() {
    initMobileMenu();
    initActiveNavHighlighting();
    initPolicyModal();
    initYear();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
