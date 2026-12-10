const { getDb, closeDb } = require('./connection');
const { MENU_PHOTO_BY_NAME, syncMenuImageUrls } = require('./menuPhotos');

/**
 * Sample menu items distributed across 4 categories:
 * Breakfast, Meals, Snacks, Beverages.
 * (No fake user accounts are seeded; admins are bootstrapped from env vars.)
 */
const SAMPLE_MENU_ITEMS = [
  // Breakfast (3)
  {
    name: 'Masala Dosa',
    description: 'Crispy rice crepe stuffed with spiced potato mash, served with chutney and sambar.',
    category: 'Breakfast',
    price: 55,
    image_url: MENU_PHOTO_BY_NAME['masala dosa'],
    stock_qty: 25,
    is_available: 1,
    is_active: 1,
  },
  {
    name: 'Idli Vada Combo',
    description: 'Two steamed idlis paired with one crispy medu vada, sambar, and coconut chutney.',
    category: 'Breakfast',
    price: 45,
    image_url: MENU_PHOTO_BY_NAME['idli vada combo'],
    stock_qty: 30,
    is_available: 1,
    is_active: 1,
  },
  {
    name: 'Poha Bowl',
    description: 'Flattened rice tossed with mustard seeds, peanuts, curry leaves, and fresh lemon.',
    category: 'Breakfast',
    price: 30,
    image_url: MENU_PHOTO_BY_NAME['poha bowl'],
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
    image_url: MENU_PHOTO_BY_NAME['veg fried rice'],
    stock_qty: 20,
    is_available: 1,
    is_active: 1,
  },
  {
    name: 'Rajma Chawal',
    description: 'Slow-cooked red kidney bean curry served over steamed rice with onion salad.',
    category: 'Meals',
    price: 80,
    image_url: MENU_PHOTO_BY_NAME['rajma chawal'],
    stock_qty: 18,
    is_available: 1,
    is_active: 1,
  },
  {
    name: 'Mini South Thali',
    description: 'Rice, two chapatis, sambar, rasam, seasonal sabzi, curd, and pickle.',
    category: 'Meals',
    price: 95,
    image_url: MENU_PHOTO_BY_NAME['mini south thali'],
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
    image_url: MENU_PHOTO_BY_NAME['samosa plate (2 pcs)'],
    stock_qty: 40,
    is_available: 1,
    is_active: 1,
  },
  {
    name: 'Veg Grilled Sandwich',
    description: 'Toasted sandwich layered with cucumber, tomato, capsicum, mint chutney, and cheese.',
    category: 'Snacks',
    price: 50,
    image_url: MENU_PHOTO_BY_NAME['veg grilled sandwich'],
    stock_qty: 22,
    is_available: 1,
    is_active: 1,
  },
  {
    name: 'Paneer Puff',
    description: 'Warm baked puff pastry filled with mildly spiced paneer cubes and herbs.',
    category: 'Snacks',
    price: 35,
    image_url: MENU_PHOTO_BY_NAME['paneer puff'],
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
    image_url: MENU_PHOTO_BY_NAME['filter coffee'],
    stock_qty: 50,
    is_available: 1,
    is_active: 1,
  },
  {
    name: 'Masala Chai',
    description: 'Hot spiced milk tea brewed with ginger, cardamom, and tea leaves.',
    category: 'Beverages',
    price: 15,
    image_url: MENU_PHOTO_BY_NAME['masala chai'],
    stock_qty: 60,
    is_available: 1,
    is_active: 1,
  },
  {
    name: 'Cold Coffee',
    description: 'Chilled blended coffee with milk, sugar, and a light cocoa dust.',
    category: 'Beverages',
    price: 45,
    image_url: MENU_PHOTO_BY_NAME['cold coffee'],
    stock_qty: 25,
    is_available: 1,
    is_active: 1,
  },
];

/**
 * Seeds menu items and updates existing image URLs inside a SQLite transaction.
 * Pass reset = true (or run with --reset) to clear existing data first.
 */
function runSeed({ reset = false } = {}) {
  const db = getDb();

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

    let itemsInserted = 0;
    for (const item of SAMPLE_MENU_ITEMS) {
      const info = insertMenuItem.run(item);
      itemsInserted += info.changes;
    }

    syncMenuImageUrls(db);

    const totalItems = db.prepare('SELECT COUNT(*) AS count FROM menu_items').get().count;

    return {
      itemsInserted,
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
      `Seed complete (reset=${reset}): inserted ${result.itemsInserted} menu items (total ${result.totalItems}).`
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
  SAMPLE_MENU_ITEMS,
};
