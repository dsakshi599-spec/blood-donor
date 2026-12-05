# Blood Donor Finder (flat zip: HTML/CSS/JS + Supabase, deploy on Vercel)

## Setup (15 minutes)
1. Supabase > SQL Editor > paste `schema.sql` > Run. (Tables are prefixed `bd_`, safe in a shared project.)
2. Supabase > Project Settings > API: copy the **publishable (anon)** key into `config.js`. Never the service_role key.
3. Auth > Providers > Email: keep confirmation ON for real use, OFF for demo day.
4. Register on the live site, then run the admin `update` line at the bottom of `schema.sql` with your email.
5. Push all files to GitHub (repo root, no folders), import in Vercel, deploy. No build step.
6. Auth > URL Configuration: add your Vercel URL as Site URL.

## Test before you present
| Test | Expected |
|---|---|
| Register donor, search B+ before approval | Not listed |
| Admin approves, search again | Listed, no phone shown |
| Logged-out user clicks Show phone | Redirected to login |
| Donor sets last donation to yesterday | Disappears from search |
| Donor unticks consent or availability | Disappears |
| Seeker calls `bd_admin_set_donor` from console | "Admins only" |
| Seeker tries `update bd_donors set status='approved'` | Permission denied |
| 4th request in a day / past date | Rejected |
| 11th phone reveal in an hour | Blocked |
| Under-18 DOB | Rejected |

## Honest gaps (say these before your examiner does)
- No phone/email OTP. The admin's phone call is the verification. That does not scale.
- No notifications, maps, donation history table or donor responses. Out of scope for this build.
- No CAPTCHA; Supabase's built-in auth rate limits are your only brute-force defence.
- A blood-group match is not compatibility. The footer says so; keep it in your viva.
- e-RaktKosh already exists. Position this as local community donor discovery, not a replacement.
