/**
 * Administrator Authentication Module (admin.html only)
 * ---------------------------------------------------------------------------
 * Uses Supabase Auth email/password login and verifies membership inside the
 * `public.admin_users` table. Ordinary authenticated users without an explicit
 * admin_users entry are immediately rejected and signed out.
 */

(function () {
  const { isSupabaseConfigured, getSupabaseClient } = window.CanadaPortalConfig;

  let currentAdmin = null;

  /**
   * Verifies that the signed-in user exists inside public.admin_users with an
   * authorized role ('admin' or 'super_admin').
   * @param {object} client
   * @param {object} user
   * @returns {Promise<object|null>}
   */
  async function verifyAdminRecord(client, user) {
    if (!client || !user || !user.id) return null;

    const { data, error } = await client
      .from('admin_users')
      .select('id, email, role, created_at')
      .eq('id', user.id)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    if (!['admin', 'super_admin'].includes(data.role)) {
      return null;
    }

    return data;
  }

  /**
   * Signs in via Supabase Auth and verifies admin_users membership.
   * @param {string} email
   * @param {string} password
   */
  async function signInAdmin(email, password) {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('Supabase is not configured. Update js/supabase-config.js first.');
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      throw new Error('Please enter both your email address and password.');
    }

    const { data, error } = await client.auth.signInWithPassword({
      email: cleanEmail,
      password
    });

    if (error) {
      throw error;
    }

    const adminRecord = await verifyAdminRecord(client, data.user);
    if (!adminRecord) {
      // Immediately sign out ordinary authenticated users.
      await client.auth.signOut();
      throw new Error('Access denied. This account is not registered as an authorized administrator.');
    }

    currentAdmin = {
      id: data.user.id,
      email: adminRecord.email || data.user.email,
      role: adminRecord.role
    };

    return currentAdmin;
  }

  /**
   * Checks for an active Supabase session and verifies admin authorization.
   */
  async function getVerifiedSessionAdmin() {
    if (!isSupabaseConfigured()) return null;
    const client = getSupabaseClient();
    if (!client) return null;

    const { data, error } = await client.auth.getSession();
    if (error || !data || !data.session || !data.session.user) {
      currentAdmin = null;
      return null;
    }

    const adminRecord = await verifyAdminRecord(client, data.session.user);
    if (!adminRecord) {
      await client.auth.signOut();
      currentAdmin = null;
      return null;
    }

    currentAdmin = {
      id: data.session.user.id,
      email: adminRecord.email || data.session.user.email,
      role: adminRecord.role
    };

    return currentAdmin;
  }

  /**
   * Triggers a Supabase Auth password reset email.
   * @param {string} email
   */
  async function sendPasswordReset(email) {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('Supabase is not configured. Update js/supabase-config.js first.');
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail) {
      throw new Error('Please enter your administrator email address.');
    }

    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    const { error } = await client.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo
    });

    if (error) {
      throw error;
    }
  }

  /**
   * Signs out the current administrator and clears cached state.
   */
  async function signOutAdmin() {
    const client = getSupabaseClient();
    if (client) {
      await client.auth.signOut();
    }
    currentAdmin = null;
  }

  function getCurrentAdmin() {
    return currentAdmin;
  }

  window.CanadaPortalAuth = {
    signInAdmin,
    getVerifiedSessionAdmin,
    sendPasswordReset,
    signOutAdmin,
    getCurrentAdmin
  };
})();
