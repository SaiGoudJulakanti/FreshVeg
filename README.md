# FreshVeg — Full-Stack Online Vegetable E-Commerce Platform

FreshVeg is a production-style online vegetable shopping platform built with **React + Vite**, **Django + Django REST Framework**, and **MongoDB** (via PyMongo).

## Architecture

- **Frontend (`frontend/`)**: React 19, Vite, React Router DOM, Axios (with JWT access/refresh interceptors), Context API (`AuthContext`, `CartContext`, `ToastContext`), Lucide React icons, and responsive green-and-white UI.
- **Backend (`backend/`)**: Python, Django 5.1, Django REST Framework, PyJWT, Django CORS Headers, Pillow, and **PyMongo** directly against MongoDB (`DATABASES = {}` — Django's SQL ORM is disabled so MongoDB is the sole application database).
- **Database (MongoDB)**: Collections `users`, `customers`, `categories`, `products`, `orders`, `contact_messages`, `newsletter_subscribers` with `ObjectId` references, `Decimal128` currency storage, and unique/query indexes.

## Project Structure

```text
FreshVeg/
├── frontend/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   ├── context/
│   │   ├── hooks/
│   │   ├── layouts/
│   │   ├── pages/
│   │   │   └── admin/
│   │   ├── services/
│   │   ├── styles/
│   │   ├── utils/
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── .env.example
│   ├── package.json
│   └── vite.config.js
├── backend/
│   ├── accounts/
│   ├── categories/
│   ├── config/
│   ├── customers/
│   ├── database/
│   ├── orders/
│   ├── products/
│   ├── .env.example
│   ├── manage.py
│   └── requirements.txt
└── README.md
```

## Setup & Running Locally

### 1. Prerequisites
- Node.js 20+
- Python 3.12+
- MongoDB Community Server running on `mongodb://localhost:27017` (or MongoDB Atlas URI)

### 2. Backend Setup
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
python manage.py seed_freshveg
python manage.py runserver 5002
```

### 3. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:5177 in your browser. Frontend connects to the backend at `http://localhost:5002/api` (`VITE_API_URL`).

## Seeded Test Accounts
- **Admin**: `admin@freshveg.local` (or username `admin`) / `Admin@1234`
- **Customer**: `priya@freshveg.local` (or username `priya_sharma`) / `Customer@1234`
