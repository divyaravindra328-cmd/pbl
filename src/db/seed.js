const bcrypt = require('bcrypt');
const { BCRYPT_ROUNDS } = require('../config/env');
const { getDb, closeDb } = require('./connection');

/**
 * Fake sample users for local MVP testing only:
 * 1 ADMIN, 1 STAFF, 3 STUDENT accounts.
 */
const SAMPLE_USERS = [
  {
    name: 'Asha Rao (Admin)',
    phone: '9000000001',
    usn: 'ADMIN001',
    password: 'Admin@123',
    role: 'ADMIN',
  },
  {
    name: 'Ravi Kumar (Staff)',
    phone: '9000000002',
    usn: 'STAFF001',
    password: 'Staff@123',
    role: 'STAFF',
  },
  {
    name: 'Ananya Sharma',
    phone: '9000000003',
    usn: '1MS23CS001',
    password: 'Student@123',
    role: 'STUDENT',
  },
  {
    name: 'Karthik Nair',
    phone: '9000000004',
    usn: '1MS23CS002',
    password: 'Student@123',
    role: 'STUDENT',
  },
  {
    name: 'Meera Iyer',
    phone: '9000000005',
    usn: '1MS23EC003',
    password: 'Student@123',
    role: 'STUDENT',
  },
];

/**
 * 12 fake sample menu items distributed evenly across 4 categories:
 * Breakfast, Meals, Snacks, Beverages.
 */
const SAMPLE_MENU_ITEMS = [
  // Breakfast (3)
  {
    name: 'Masala Dosa',
    description: 'Crispy rice crepe stuffed with spiced potato mash, served with chutney and sambar.',
    category: 'Breakfast',
    price: 55,
    image_url: '/images/masala-dosa.svg',
    stock_qty: 25,
    is_available: 1,
    is_active: 1,
  },
  {
    name: 'Idli Vada Combo',
    description: 'Two steamed idlis paired with one crispy medu vada, sambar, and coconut chutney.',
    category: 'Breakfast',
    price: 45,
    image_url: '/images/idli-vada.svg',
    stock_qty: 30,
    is_available: 1,
    is_active: 1,
  },
  {
    name: 'Poha Bowl',
    description: 'Flattened rice tossed with mustard seeds, peanuts, curry leaves, and fresh lemon.',
    category: 'Breakfast',
    price: 30,
    image_url: '/images/poha-bowl.svg',
    stock_qty: 20,
    is_available: 1,
    is_active: 1,
  },

  // Meals (3)
  {
    name: 'Veg Fried Rice',
    description: 'Wok-tossed basmati rice with mixed vegetables, soy seasoning, and spring onions.',
    category: 'Meals',
    price: 75,
    image_url: '/images/veg-fried-rice.svg',
    stock_qty: 20,
    is_available: 1,
    is_active: 1,
  },
  {
    name: 'Rajma Chawal',
    description: 'Slow-cooked red kidney bean curry served over steamed rice with onion salad.',
    category: 'Meals',
    price: 80,
    image_url: '/images/rajma-chawal.svg',
    stock_qty: 18,
    is_available: 1,
    is_active: 1,
  },
  {
    name: 'Mini South Thali',
    description: 'Rice, two chapatis, sambar, rasam, seasonal sabzi, curd, and pickle.',
    category: 'Meals',
    price: 95,
    image_url: '/images/mini-thali.svg',
    stock_qty: 15,
    is_available: 1,
    is_active: 1,
  },

  // Snacks (3)
  {
    name: 'Samosa Plate (2 pcs)',
    description: 'Golden flaky pastry pockets filled with spiced potatoes and green peas.',
    category: 'Snacks',
    price: 30,
    image_url: '/images/samosa.svg',
    stock_qty: 40,
    is_available: 1,
    is_active: 1,
  },
  {
    name: 'Veg Grilled Sandwich',
    description: 'Toasted sandwich layered with cucumber, tomato, capsicum, mint chutney, and cheese.',
    category: 'Snacks',
    price: 50,
    image_url: '/images/veg-sandwich.svg',
    stock_qty: 22,
    is_available: 1,
    is_active: 1,
  },
  {
    name: 'Paneer Puff',
    description: 'Warm baked puff pastry filled with mildly spiced paneer cubes and herbs.',
    category: 'Snacks',
    price: 35,
    image_url: '/images/paneer-puff.svg',
    stock_qty: 24,
    is_available: 1,
    is_active: 1,
  },

  // Beverages (3)
  {
    name: 'Filter Coffee',
    description: 'Traditional South Indian brewed coffee topped with frothy hot milk.',
    category: 'Beverages',
    price: 20,
    image_url: '/images/filter-coffee.svg',
    stock_qty: 50,
    is_available: 1,
    is_active: 1,
  },
  {
    name: 'Masala Chai',
    description: 'Hot spiced milk tea brewed with ginger, cardamom, and tea leaves.',
    category: 'Beverages',
    price: 15,
    image_url: '/images/masala-chai.svg',
    stock_qty: 60,
    is_available: 1,
    is_active: 1,
  },
  {
    name: 'Cold Coffee',
    description: 'Chilled blended coffee with milk, sugar, and a light cocoa dust.',
    category: 'Beverages',
    price: 45,
    image_url: '/images/cold-coffee.svg',
    stock_qty: 25,
    is_available: 1,
    is_active: 1,
  },
];

/**
 * Seeds users and menu items inside a single SQLite transaction.
 * Pass reset = true (or run with --reset) to clear existing data first.
 */
function runSeed({ reset = false } = {}) {
  const db = getDb();

  // Hash passwords before entering the synchronous SQLite transaction
  const preparedUsers = SAMPLE_USERS.map((user) => ({
    name: user.name,
    phone: user.phone,
    usn: user.usn,
    password_hash: bcrypt.hashSync(user.password, BCRYPT_ROUNDS),
    role: user.role,
  }));

  const insertUser = db.prepare(`
    INSERT OR IGNORE INTO users (name, phone, usn, password_hash, role)
    VALUES (@name, @phone, @usn, @password_hash, @role)
  `);

  const insertMenuItem = db.prepare(`
    INSERT OR IGNORE INTO menu_items
      (name, description, category, price, image_url, stock_qty, is_available, is_active)
    VALUES
      (@name, @description, @category, @price, @image_url, @stock_qty, @is_available, @is_active)
  `);

  const seedTransaction = db.transaction(() => {
    if (reset) {
      db.exec(`
        DELETE FROM feedback;
        DELETE FROM order_status_history;
        DELETE FROM order_items;
        DELETE FROM orders;
        DELETE FROM menu_items;
        DELETE FROM users;
      `);
    }

    let usersInserted = 0;
    for (const user of preparedUsers) {
      const info = insertUser.run(user);
      usersInserted += info.changes;
    }

    let itemsInserted = 0;
    for (const item of SAMPLE_MENU_ITEMS) {
      const info = insertMenuItem.run(item);
      itemsInserted += info.changes;
    }

    const totalUsers = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
    const totalItems = db.prepare('SELECT COUNT(*) AS count FROM menu_items').get().count;

    return {
      usersInserted,
      itemsInserted,
      totalUsers,
      totalItems,
    };
  });

  return seedTransaction();
}

// Allow running directly via `node src/db/seed.js` or `npm run seed`
if (require.main === module) {
  const reset = process.argv.includes('--reset');
  try {
    const result = runSeed({ reset });
    console.log(
      `Seed complete (reset=${reset}): inserted ${result.usersInserted} users (total ${result.totalUsers}), ${result.itemsInserted} menu items (total ${result.totalItems}).`
    );
  } catch (err) {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  } finally {
    closeDb();
  }
}

module.exports = {
  runSeed,
  SAMPLE_USERS,
  SAMPLE_MENU_ITEMS,
};
