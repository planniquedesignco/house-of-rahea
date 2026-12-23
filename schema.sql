CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, sku TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT 'Uncategorised', compare_at_cents INTEGER NOT NULL DEFAULT 0, low_stock_threshold INTEGER NOT NULL DEFAULT 5, weight_g INTEGER NOT NULL DEFAULT 0, featured INTEGER NOT NULL DEFAULT 0, subtitle TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', price_cents INTEGER NOT NULL CHECK(price_cents>=0), stock INTEGER NOT NULL DEFAULT 0 CHECK(stock>=0), image TEXT NOT NULL DEFAULT '', badge TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, gallery TEXT NOT NULL DEFAULT '[]', variant_group TEXT NOT NULL DEFAULT '', variant_label TEXT NOT NULL DEFAULT '', components TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, customer_name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, postcode TEXT NOT NULL, city TEXT NOT NULL, region TEXT NOT NULL, subtotal_cents INTEGER NOT NULL, shipping_cents INTEGER NOT NULL, total_cents INTEGER NOT NULL, discount_cents INTEGER NOT NULL DEFAULT 0, coupon_code TEXT NOT NULL DEFAULT '', payment_status TEXT NOT NULL DEFAULT 'pending', fulfillment_status TEXT NOT NULL DEFAULT 'unfulfilled', payment_reference TEXT, tracking_number TEXT, courier TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, paid_at TEXT, cancelled_at TEXT);
CREATE TABLE IF NOT EXISTS order_items (order_id TEXT NOT NULL, product_id INTEGER NOT NULL, name TEXT NOT NULL, price_cents INTEGER NOT NULL, quantity INTEGER NOT NULL, PRIMARY KEY(order_id,product_id));
CREATE TABLE IF NOT EXISTS audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS admin_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
INSERT OR IGNORE INTO settings(key,value) VALUES ('shipping_west','1200'),('shipping_east','1200'),('free_shipping_above','0'),('store_name','House of RAHEA');
INSERT OR IGNORE INTO settings VALUES ('sections','[]'),('free_enabled','0'),('announcement','Discover House of RAHEA');


INSERT OR IGNORE INTO settings VALUES ('categories','["Shawl","Inner","Baju Kurung"]');
CREATE TABLE IF NOT EXISTS stock_reservations (order_id TEXT NOT NULL, product_id INTEGER NOT NULL, quantity INTEGER NOT NULL CHECK(quantity>0));
CREATE INDEX IF NOT EXISTS reservation_order ON stock_reservations(order_id);
CREATE UNIQUE INDEX IF NOT EXISTS unique_bill ON orders(payment_reference) WHERE payment_reference IS NOT NULL;
CREATE TABLE IF NOT EXISTS email_history (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT NOT NULL, kind TEXT NOT NULL, recipient TEXT NOT NULL, subject TEXT NOT NULL, html TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, provider_id TEXT, reason TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TRIGGER IF NOT EXISTS reserve_stock AFTER INSERT ON order_items BEGIN
  INSERT INTO stock_reservations(order_id,product_id,quantity)
  SELECT NEW.order_id, NEW.product_id, NEW.quantity FROM products
  WHERE id=NEW.product_id AND active=1 AND json_array_length(components)=0;
  INSERT INTO stock_reservations(order_id,product_id,quantity)
  SELECT NEW.order_id, CAST(json_extract(j.value,'$.id') AS INTEGER), NEW.quantity*CAST(json_extract(j.value,'$.qty') AS INTEGER)
  FROM products p, json_each(p.components) j WHERE p.id=NEW.product_id AND p.active=1;
  SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM products WHERE id=NEW.product_id AND active=1) THEN RAISE(ABORT,'stock unavailable') END;
END;
CREATE TRIGGER IF NOT EXISTS reservation_debit BEFORE INSERT ON stock_reservations BEGIN
  SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM products WHERE id=NEW.product_id AND active=1 AND stock>=NEW.quantity) THEN RAISE(ABORT,'insufficient stock') END;
  UPDATE products SET stock=stock-NEW.quantity WHERE id=NEW.product_id;
END;

CREATE TRIGGER IF NOT EXISTS release_cancelled_reservations AFTER UPDATE OF payment_status ON orders WHEN OLD.payment_status='pending' AND NEW.payment_status='cancelled' BEGIN
 UPDATE products SET stock=stock+COALESCE((SELECT SUM(quantity) FROM stock_reservations WHERE order_id=NEW.id AND product_id=products.id),0) WHERE id IN (SELECT product_id FROM stock_reservations WHERE order_id=NEW.id);
 DELETE FROM stock_reservations WHERE order_id=NEW.id;
END;
