<p align="center">
  <img src="frontend/public/brand/basadekho-slogan.svg" alt="বাসা দেখো: জেনেশুনে ভাড়া নাও।" width="520">
</p>

# বাসা দেখো (BasaDekho)

A full-stack rental platform for Bangladesh, in Bangla. It takes landlords and tenants from the to-let post all the way to monthly bills, so tenants can look properly before they rent: **জেনেশুনে ভাড়া নাও।**

## Features

- **House search** by area (division to thana), rent, rooms, size, tenant type and amenities, open to everyone
- **To-let posts** with photos; the landlord's contact details are shown only to logged-in users
- **Live chat** between tenant and landlord, with typing indicators, read receipts and instant notifications
- **Rent requests**: accepting one creates the tenancy, marks the post rented and closes the other requests in one step
- **Police-station tenant form and NID** filled in online and approved by the landlord
- **Monthly bills** for rent, gas, water, electricity and more, with payment confirmation and due-date reminders
- **Two-way reviews**: tenants review the home, landlords review the tenant
- **Admin panel** in Bangla, themed to match the site, for handling reports and moderation

## Tech stack

| | |
|---|---|
| Backend | Python, Django 5.2, Django REST Framework, JWT auth, Django Channels (WebSockets) |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, React Router, react-i18next |
| Data | PostgreSQL (SQLite in development), Cloudinary for files |
| Hosting | Render (API), Vercel (site), Neon (database) |

## Engineering highlights

- **Realtime:** one authenticated WebSocket per user carries chat, typing, read receipts and notifications. The token is checked during the handshake and connections from unknown sites are refused.
- **Privacy:** NID and passport numbers are encrypted in the database. Identity documents have no public link and are streamed only to the tenant and that flat's landlord.
- **Integrity in the database:** one running tenancy per flat, one bill per type per month and one review per side are enforced by database constraints, not only by code.
- **Role-based access:** every endpoint checks whether the user is the landlord or the tenant of that specific flat.
- **Bangla first:** every UI string lives in one translation file and the API returns codes, not labels, so adding English is one more file.
- **Tested:** 55 automated tests cover the rental workflow, permissions and every database rule, and pass on both SQLite and PostgreSQL.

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

The API runs on Render (`render.yaml`), the site on Vercel (`frontend/vercel.json`), the database on Neon and files on Cloudinary. `backend/.env.example` lists every setting.
