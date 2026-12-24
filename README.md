<p align="center">
  <img src="frontend/public/brand/basadekho-slogan.svg" alt="বাসা দেখো: জেনেশুনে ভাড়া নাও।" width="520">
</p>

# বাসা দেখো (BasaDekho)

**Live site: [basadekho.vercel.app](https://basadekho.vercel.app)**

A full-stack rental platform for Bangladesh, in Bangla. It takes landlords and tenants from the to-let post all the way to monthly bills, so tenants can look properly before they rent: **জেনেশুনে ভাড়া নাও।**

## Features

- **House search** by area (division to thana), rent, rooms, size, tenant type and amenities, open to everyone
- **To-let posts** with photos; the landlord's contact details are shown only to logged-in users
- **Live chat** between tenant and landlord, with photos, typing indicators, read receipts and instant notifications
- **Rent requests**: accepting one creates the tenancy, marks the post rented and closes the other requests in one step
- **Police-station tenant form and NID** filled in online and approved by the landlord
- **Monthly bills** for rent, gas, water, electricity and more, with payment confirmation and due-date reminders
- **Two-way reviews**: tenants review the home, landlords review the tenant
- **Profile** with a photo cropper (drag and zoom); any photo is shrunk to under 100 KB in the browser before upload
- **Made for phones**: slide-in side menu, touch-friendly pages, and a friendly waiting screen while the free server wakes up
- **Admin panel** in Bangla, themed to match the site, for handling reports and moderation

## Screenshots

<p align="center">
  <img src="docs/screenshots/search.webp" alt="House search with filters and to-let posts" width="100%">
</p>

| To-let post | Landlord's posts |
|:---:|:---:|
| <img src="docs/screenshots/listing.webp" alt="A to-let post with photos, rent and the landlord's contact"> | <img src="docs/screenshots/landlord-posts.webp" alt="A landlord's own to-let posts"> |
| **Live chat** | **Rent requests** |
| <img src="docs/screenshots/chat.webp" alt="Chat between a tenant and a landlord"> | <img src="docs/screenshots/requests.webp" alt="Rent requests a landlord can confirm or turn down"> |
| **Monthly bills** | **Notifications** |
| <img src="docs/screenshots/bills.webp" alt="Monthly bills with payment status"> | <img src="docs/screenshots/notifications.webp" alt="Notification panel with requests and payments"> |

**Profile photo: drag, zoom, confirm**

<p align="center">
  <img src="docs/screenshots/photo-crop.webp" alt="Cropping a profile photo before upload" width="70%">
</p>

**On a phone**

<p align="center">
  <img src="docs/screenshots/mobile-search.webp" alt="House search on a phone" width="30%">
  &nbsp;
  <img src="docs/screenshots/mobile-menu.webp" alt="Side menu open over a blurred page" width="30%">
  &nbsp;
  <img src="docs/screenshots/mobile-listing.webp" alt="A to-let post on a phone" width="30%">
</p>
<p align="center">
  <img src="docs/screenshots/mobile-chat.webp" alt="Chat on a phone" width="30%">
  &nbsp;
  <img src="docs/screenshots/mobile-bills.webp" alt="Monthly bills on a phone" width="30%">
</p>

<sub>Screenshots use demo data.</sub>

## Tech stack

| | |
|---|---|
| Backend | Python, Django 5.2, Django REST Framework, JWT auth, Django Channels (WebSockets) |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, React Router, react-i18next, Lucide icons |
| Data | PostgreSQL (SQLite in development), Cloudinary for files |
| Hosting | Render (API), Vercel (site, Web Analytics), Neon (database) |

## Engineering highlights

- **Realtime:** one authenticated WebSocket per user carries chat, typing, read receipts and notifications. The token is checked during the handshake and connections from unknown sites are refused.
- **Privacy:** NID and passport numbers are encrypted in the database. Identity documents have no public link and are streamed only to the tenant and that flat's landlord.
- **Integrity in the database:** one running tenancy per flat, one bill per type per month and one review per side are enforced by database constraints, not only by code.
- **Role-based access:** every endpoint checks whether the user is the landlord or the tenant of that specific flat.
- **Bangla first:** every UI string lives in one translation file and the API returns codes, not labels, so adding English is one more file.
- **Tested:** 59 automated tests cover the rental workflow, permissions and every database rule, and pass on both SQLite and PostgreSQL.

## Project structure

```
backend/
  accounts/     users, phone login, profiles
  properties/   areas, buildings, flats, to-let posts, search
  chat/         conversations, messages, WebSocket consumer
  rentals/      rent requests, tenancies, police form, documents
  billing/      bills, payments, monthly jobs
  community/    reviews, reports, notifications
frontend/src/
  pages/  components/  lib/  i18n/
```

## Run it locally

Needs Python 3.12+ and Node 20+.

```bash
# backend
cd backend
python -m venv .venv
.venv/Scripts/activate        # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_areas      # divisions, districts and thanas of Bangladesh
python manage.py createsuperuser # admin account (logs in with a phone number)
python manage.py runserver       # http://127.0.0.1:8000, admin at /admin/

# frontend (second terminal)
cd frontend
npm install
npm run dev                      # http://localhost:5173
```

## Tests

```bash
cd backend && python manage.py test
cd frontend && npm run typecheck && npm run build
```

## Deployment

The API runs on Render (`render.yaml`), the site on Vercel (`frontend/vercel.json`), the database on Neon and files on Cloudinary. Monthly bills and reminders are started by an outside scheduler calling a secret-protected endpoint (`backend/core/cron.py`), so no background worker is needed. `backend/.env.example` lists every setting.

Render's free server sleeps after 15 quiet minutes. The site wakes it and waits by itself (`frontend/src/lib/server.ts`), and `/admin` on the site opens the admin panel the same way, so share that address rather than Render's.
