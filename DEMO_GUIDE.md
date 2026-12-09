# Smart Canteen MVP — Architecture, Diagrams & Demo Guide

## 1. System Architecture

```mermaid
flowchart LR
  UI["Mobile-First Web UI (HTML/CSS/Vanilla JS)"] -->|HTTPS/HTTP JSON + JWT| API["Express.js REST API"]
  API --> Auth["JWT Auth & Role Middleware"]
  Auth --> Routes["Auth / Menu / Orders / Feedback / Admin"]
  Routes --> Tx["better-sqlite3 Transactions"]
  Tx --> DB[("SQLite (data/canteen.db)")]
```

## 2. Database ER Overview

```mermaid
erDiagram
  users ||--o{ orders : places
  users ||--o{ order_status_history : changes
  users ||--o{ feedback : submits
  orders ||--|{ order_items : contains
  orders ||--|{ order_status_history : logs
  menu_items ||--o{ order_items : referenced_in
  order_items ||--o| feedback : receives_unique

  users {
    int id PK
    text name
    text phone UK
    text usn UK
    text role
  }
  menu_items {
    int id PK
    text name UK
    text category
    real price
    int stock_qty
    int is_available
    int is_active
  }
  orders {
    int id PK
    text order_number UK
    int student_id FK
    text status
    real subtotal
    text payment_mode
    text payment_status
    text order_type
  }
```

## 3. Order Status State Machine

```mermaid
stateDiagram-v2
  [*] --> PLACED: Student Checkout (DB Tx)
  PLACED --> PREPARING: Staff / Admin
  PLACED --> CANCELLED: Student (own) or Staff / Admin (restores stock)
  PREPARING --> READY: Staff / Admin
  PREPARING --> CANCELLED: Staff / Admin (restores stock)
  READY --> COMPLETED: Staff / Admin
  COMPLETED --> [*]
  CANCELLED --> [*]
```

---

## 4. Live Presentation / Viva Walkthrough (5 Minutes)

1. **System Readiness:**
   - Open `http://localhost:3000/` and show the green **Online** status badge in the top bar (driven by `GET /api/health`).
   - Show mobile responsiveness via browser DevTools (sticky cart bar, scrollable category chips).
2. **Student Ordering & Server Validation:**
   - Click **Sign In** → **Student (Ananya)** (or register a new student under **Student Sign Up**).
   - Filter menu by category (`Breakfast`, `Snacks`) or **In Stock Only**, click a rating link to inspect dish reviews, and add items to cart.
   - Click **Checkout**, pick `PRE_ORDER` (enter a pickup time) and `UPI` (note: label-only, no payment gateway), and place the order.
   - Open **My Orders** → expand **Status Timeline** → click **Token Receipt** to show the printable token (`SC-1001`).
   - Place a second order and click **Cancel Order** while `PLACED` to show stock automatically restoring.
3. **Staff Kitchen Queue & Stock Control:**
   - Sign out → **Sign In** as **Staff (Ravi)**.
   - In **Kitchen Queue**, advance the order through **Start Preparing** → **Mark Ready** → **Complete Pickup**, and click **Mark Paid**.
   - Open **Live Board** to show real-time status columns and estimated wait time.
   - Open **Stock Control** to adjust an item's stock count or mark it **Sold Out**.
4. **Student Feedback & Admin Analytics:**
   - Sign back in as **Student (Ananya)** → go to **My Orders** → submit a 5-star rating + comment on the `COMPLETED` item (show it locks to 1 review per order item).
   - Sign in as **Admin (Asha)** → review **Analytics** (revenue, top sellers, low-stock alerts), click **Download Orders CSV**, inspect **Manage Menu**, **Users**, and **Feedback**.
5. **Security & Automated Tests:**
   - Run `node --test tests/api.test.js` in the terminal to demonstrate automated verification of DB-calculated pricing, transaction rollback, role checks, invalid status jump rejection, and feedback uniqueness.
