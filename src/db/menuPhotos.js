// Case-insensitive menu item name to local photo path mapping
const MENU_PHOTO_BY_NAME = {
  'cold coffee': '/images/cold-coffee.jpg',
  'filter coffee': '/images/filter-coffee.jpg',
  'masala chai': '/images/masala-chai.jpg',
  'idli vada combo': '/images/idli-vada-combo.jpg',
  'masala dosa': '/images/masala-dosa.jpg',
  'poha bowl': '/images/poha-bowl.jpg',
  'mini south thali': '/images/mini-south-thali.jpg',
  'rajma chawal': '/images/rajma-chawal.jpg',
  'veg fried rice': '/images/veg-fried-rice.jpg',
  'paneer puff': '/images/paneer-puff.jpg',
  'samosa plate (2 pcs)': '/images/samosa.jpg',
  'veg grilled sandwich': '/images/veg-grilled-sandwich.jpg',
};

/**
 * Updates existing menu_items rows to use matching local photo paths (case-insensitive).
 */
function syncMenuImageUrls(db) {
  const updateStmt = db.prepare(
    `UPDATE menu_items
     SET image_url = ?, updated_at = datetime('now')
     WHERE LOWER(name) = ? AND COALESCE(image_url, '') != ?`
  );

  const tx = db.transaction(() => {
    for (const [lowerName, photoPath] of Object.entries(MENU_PHOTO_BY_NAME)) {
      updateStmt.run(photoPath, lowerName, photoPath);
    }
  });

  tx();
}

module.exports = {
  MENU_PHOTO_BY_NAME,
  syncMenuImageUrls,
};
