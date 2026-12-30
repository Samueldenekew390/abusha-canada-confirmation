# Canada Application Status Portal (Independent Demonstration Platform)

A two-page application status demonstration portal built strictly with **HTML5**, **CSS3**, **vanilla JavaScript**, and **Supabase** (Authentication, PostgreSQL with Row Level Security, Storage, and Realtime).

> **Important Identity Notice:** This is an **independent application-status demonstration platform**, not an official Government of Canada website and not affiliated with Immigration, Refugees and Citizenship Canada (IRCC). Displayed records and statuses are demonstration entries and do not represent official immigration decisions or approvals.

---

## Project Structure

```text
canada-portal/
├── index.html            # Public website (hero, About Canada, 8 cities, status records)
├── admin.html            # Completely separate authenticated administrator console
├── supabase-schema.sql   # Complete SQL schema, masked RPC, RLS policies, and Storage rules
├── css/
│   ├── style.css         # Public portal styles
│   └── admin.css         # Admin console styles
├── js/
│   ├── supabase-config.js # Supabase URL / anon key placeholders and shared helpers
│   ├── applicants.js      # Public records fetching, search, filtering, modal details
│   ├── main.js            # Public navigation, active section observer, policy modal
│   ├── auth.js            # Admin Supabase Auth login, role verification, reset, logout
│   └── admin.js           # Admin CRUD, photo uploads, status manager, logs, Realtime sync
└── README.md
```

---

## Security & Privacy Architecture

1. **Direct table lockdown:** Row Level Security (RLS) restricts all direct `SELECT`, `INSERT`, `UPDATE`, and `DELETE` access on `public.applicants` to authenticated users who exist inside `public.admin_users`.
2. **Server-enforced public masking:** The public website calls the PostgreSQL `SECURITY DEFINER` RPC function `public.get_public_applicants()`, which returns **only published rows** (`is_published = TRUE`), masks passport numbers (e.g., `••••••4821`), and returns `'Private Information'` for every phone number. Raw phone numbers and full passport values never leave the database for public visitors.
3. **Immutable audit logs:** Every create, edit, status change, and delete action is recorded in `public.activity_logs`, with `UPDATE` and `DELETE` disallowed under RLS.
4. **No service-role key in frontend:** Only the public Supabase `anon` key belongs in `js/supabase-config.js`.
5. **Safe DOM rendering:** All dynamic text is inserted with `textContent` and validated image URLs to prevent XSS.
6. **Live updates without leaking PII:** When an admin updates a record, `admin.js` broadcasts a lightweight `records_changed` signal over the `portal-updates` Supabase Realtime channel so open `index.html` visitors re-fetch `get_public_applicants()`.

---

## Step 1: Create Your Supabase Project & Run SQL Schema

1. Sign in to [supabase.com](https://supabase.com) and create a new project.
2. Open **SQL Editor → New Query**.
3. Paste the entire contents of **`supabase-schema.sql`** and click **Run**.

This creates:
- Tables: `public.applicants`, `public.admin_users`, `public.activity_logs`
- Functions: `public.is_admin()`, `public.mask_passport()`, `public.get_public_applicants()`, `public.handle_updated_at()`
- Read-only public view: `public.public_applicants`
- Storage bucket: `applicant-photos` (public read, admin-only upload/update/delete, JPEG/PNG/WebP only, 5 MB max)
- Row Level Security (RLS) policies on all tables and storage objects
- Realtime publication membership for `public.applicants`

---

## Step 2: Configure `js/supabase-config.js`

1. In your Supabase Dashboard, navigate to **Project Settings → API**.
2. Copy your **Project URL** and **`anon` public** key.
3. Open `js/supabase-config.js` and replace the placeholders:

```javascript
const SUPABASE_CONFIG = Object.freeze({
  SUPABASE_URL: 'https://YOUR-PROJECT-REF.supabase.co',
  SUPABASE_ANON_KEY: 'YOUR-ANON-PUBLIC-KEY',
  STORAGE_BUCKET: 'applicant-photos',
  REALTIME_CHANNEL: 'portal-updates'
});
```

> Never paste your `service_role` secret key into frontend JavaScript.

---

## Step 3: Verify Storage Bucket (`applicant-photos`)

The SQL script creates `applicant-photos` automatically. To verify:
1. Open **Storage** in your Supabase Dashboard.
2. Confirm **`applicant-photos`** exists, is set to **Public** (for approved display photos only), has a **5 MB** file size limit, and allows `image/jpeg`, `image/png`, and `image/webp`.
3. Under **Policies**, verify that anonymous visitors only have `SELECT`, while `INSERT`, `UPDATE`, and `DELETE` require `public.is_admin()`.

---

## Step 4: Create Your First Administrator Account

Public admin self-registration is intentionally disabled. Create administrators manually:

1. In Supabase Dashboard, go to **Authentication → Users → Add user → Create new user**.
2. Enter the administrator's email and a strong password, and check **Auto Confirm User**.
3. Copy the newly created user's **UUID**.
4. Open **SQL Editor → New Query** and run:

```sql
INSERT INTO public.admin_users (id, email, role)
VALUES ('PASTE-AUTH-USER-UUID-HERE', 'admin@yourdomain.com', 'super_admin')
ON CONFLICT (id) DO NOTHING;
```

5. Open `admin.html` and sign in with that email and password. Any ordinary authenticated user without a matching row in `public.admin_users` is automatically rejected and signed out.

### Configure Password Reset Redirect URL
1. In Supabase Dashboard, go to **Authentication → URL Configuration**.
2. Set **Site URL** to your deployed domain (e.g., `https://your-site.netlify.app`).
3. Add `https://your-site.netlify.app/admin.html` to **Redirect URLs**.

---

## Step 5: Deployment Instructions

Because this portal uses pure HTML, CSS, and vanilla JavaScript, it deploys directly as a static site with zero build configuration required.

### Option A: GitHub Pages
1. Push the project files (`index.html`, `admin.html`, `css/`, `js/`, and image assets) to a GitHub repository.
2. Open **Settings → Pages**.
3. Under **Source**, choose **Deploy from a branch**, select `main` and `/ (root)`, then click **Save**.
4. Access your public site at `https://<username>.github.io/<repo>/` and admin console at `https://<username>.github.io/<repo>/admin.html`.

### Option B: Netlify
1. Log in to [netlify.com](https://www.netlify.com) and click **Add new site → Import an existing project** (or drag and drop the folder into Netlify Drop).
2. Leave **Build command** empty and set **Publish directory** to `.` (or `dist` if building via Vite).
3. Deploy the site and add your Netlify URL (`https://<site>.netlify.app/admin.html`) to Supabase **Authentication → URL Configuration → Redirect URLs**.

### Option C: Vercel
1. Log in to [vercel.com](https://vercel.com) and click **Add New → Project**.
2. Select your repository.
3. Choose **Framework Preset: Other**, leave **Build Command** blank, and leave **Output Directory** blank (serving the root files directly).
4. Click **Deploy**, then add your Vercel URL (`https://<project>.vercel.app/admin.html`) to Supabase **Authentication → URL Configuration → Redirect URLs**.

---

## Notes on Unconfigured Preview

Before you insert your Supabase credentials into `js/supabase-config.js`, the portal intentionally displays **zero hardcoded applicant records** and shows a clear configuration notice in both `index.html` and `admin.html`. Once connected, all records added in `admin.html` persist in PostgreSQL and appear immediately on `index.html`.
