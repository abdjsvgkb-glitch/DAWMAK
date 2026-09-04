<?php
header('Access-Control-Allow-Origin: http://localhost:3000');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

$dbFile = __DIR__ . '/database.sqlite';
$db = new PDO('sqlite:' . $dbFile);
$db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

function initDatabase($db) {
    $db->exec("CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'pharmacy',
        store_name TEXT,
        store_color TEXT,
        min_order_amount REAL DEFAULT 0,
        store_banner_url TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )");

    $db->exec("CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        scientific_name TEXT NOT NULL,
        price REAL NOT NULL,
        quantity INTEGER NOT NULL,
        expiry_date TEXT NOT NULL,
        bonus_quantity INTEGER DEFAULT 0,
        bonus_threshold INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    )");

    $db->exec("CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        pharmacy_id INTEGER NOT NULL,
        drug_store_id INTEGER NOT NULL,
        preparer_id INTEGER,
        customer_name TEXT,
        total_amount REAL NOT NULL,
        status TEXT DEFAULT 'pending',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (pharmacy_id) REFERENCES users(id),
        FOREIGN KEY (drug_store_id) REFERENCES users(id),
        FOREIGN KEY (preparer_id) REFERENCES preparers(id)
    )");

    $db->exec("CREATE TABLE IF NOT EXISTS preparers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        phone TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    )");

    $db->exec("CREATE TABLE IF NOT EXISTS returns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        product_id INTEGER NOT NULL,
        quantity INTEGER NOT NULL,
        reason TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id),
        FOREIGN KEY (product_id) REFERENCES products(id)
    )");

    $db->exec("CREATE TABLE IF NOT EXISTS warranties (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        product_id INTEGER NOT NULL,
        client_name TEXT,
        phone TEXT,
        expiry_date TEXT,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id),
        FOREIGN KEY (product_id) REFERENCES products(id)
    )");

    $db->exec("CREATE TABLE IF NOT EXISTS warehouses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        location TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    )");

    $db->exec("CREATE TABLE IF NOT EXISTS order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        product_id INTEGER NOT NULL,
        quantity INTEGER NOT NULL,
        price REAL NOT NULL,
        is_bonus BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (order_id) REFERENCES orders(id),
        FOREIGN KEY (product_id) REFERENCES products(id)
    )");

    $db->exec("CREATE TABLE IF NOT EXISTS inventory_batches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        batch_number TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        expiry_date TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (product_id) REFERENCES products(id)
    )");

    $db->exec("CREATE TABLE IF NOT EXISTS personal_access_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tokenable_type TEXT NOT NULL,
        tokenable_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        token TEXT NOT NULL UNIQUE,
        abilities TEXT,
        last_used_at DATETIME,
        expires_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )");
    
    $db->exec("CREATE TABLE IF NOT EXISTS marketplace_listings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        makhkhir_id INTEGER NOT NULL,
        product_id INTEGER NOT NULL,
        marketplace_price REAL NOT NULL,
        quantity_for_sale INTEGER NOT NULL,
        bonus_quantity INTEGER DEFAULT 0,
        description TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (makhkhir_id) REFERENCES users(id),
        FOREIGN KEY (product_id) REFERENCES products(id)
    )");
    
    $db->exec("CREATE TABLE IF NOT EXISTS clients (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        email TEXT,
        phone TEXT,
        balance_due REAL DEFAULT 0,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    )");

    migrateUsersRoleColumn($db);
    ensureColumn($db, 'orders', 'supplier_id', 'INTEGER');
    ensureColumn($db, 'orders', 'cashier_id', 'INTEGER');
    ensureColumn($db, 'orders', 'supplier_started_at', 'DATETIME');
    ensureColumn($db, 'orders', 'supplier_completed_at', 'DATETIME');
    ensureColumn($db, 'order_items', 'is_prepared', 'INTEGER DEFAULT 0');
}

initDatabase($db);

function ensureColumn($db, $table, $column, $definition) {
    $stmt = $db->query("PRAGMA table_info($table)");
    $columns = array_column($stmt->fetchAll(PDO::FETCH_ASSOC), 'name');
    if (!in_array($column, $columns, true)) {
        $db->exec("ALTER TABLE $table ADD COLUMN $column $definition");
    }
}

function migrateUsersRoleColumn($db) {
    $stmt = $db->prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'");
    $stmt->execute();
    $sql = (string) $stmt->fetchColumn();

    if (!str_contains($sql, "CHECK(role IN ('pharmacy', 'drug_store'))")) {
        return;
    }

    $db->beginTransaction();
    try {
        $db->exec("ALTER TABLE users RENAME TO users_old");
        $db->exec("CREATE TABLE users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'pharmacy',
            store_name TEXT,
            store_color TEXT,
            min_order_amount REAL DEFAULT 0,
            store_banner_url TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )");
        $db->exec("INSERT INTO users (id, name, email, password, role, store_name, store_color, min_order_amount, store_banner_url, created_at, updated_at)
            SELECT id, name, email, password, role, store_name, store_color, min_order_amount, store_banner_url, created_at, updated_at FROM users_old");
        $db->exec("DROP TABLE users_old");
        $db->commit();
    } catch (Throwable $e) {
        $db->rollBack();
        throw $e;
    }
}

function generateToken($userId) {
    return 'token_' . $userId . '_' . bin2hex(random_bytes(16));
}

function getUserFromToken($db, $token) {
    $stmt = $db->prepare("SELECT tokenable_id FROM personal_access_tokens WHERE token = ?");
    $stmt->execute([$token]);
    $tokenData = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$tokenData) return null;
    
    $stmt = $db->prepare("SELECT * FROM users WHERE id = ?");
    $stmt->execute([$tokenData['tokenable_id']]);
    return $stmt->fetch(PDO::FETCH_ASSOC);
}

$uri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'POST' && $uri === '/api/register') {
    $data = json_decode(file_get_contents('php://input'), true);
    $allowedRoles = ['pharmacy', 'drug_store'];
    if (!in_array($data['role'] ?? '', $allowedRoles, true)) {
        http_response_code(422);
        echo json_encode(['message' => 'الدور المحدد غير صحيح.']);
        exit();
    }

    $hashedPassword = password_hash($data['password'], PASSWORD_DEFAULT);
    
    $stmt = $db->prepare("INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)");
    $stmt->execute([$data['name'], $data['email'], $hashedPassword, $data['role']]);
    $userId = $db->lastInsertId();
    
    $token = generateToken($userId);
    $stmt = $db->prepare("INSERT INTO personal_access_tokens (tokenable_type, tokenable_id, name, token) VALUES (?, ?, ?, ?)");
    $stmt->execute(['App\\Models\\User', $userId, 'auth_token', $token]);
    
    $stmt = $db->prepare("SELECT * FROM users WHERE id = ?");
    $stmt->execute([$userId]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);
    unset($user['password']);
    
    echo json_encode(['user' => $user, 'token' => $token]);
    exit();
}

if ($method === 'POST' && $uri === '/api/login') {
    $data = json_decode(file_get_contents('php://input'), true);
    
    $stmt = $db->prepare("SELECT * FROM users WHERE email = ?");
    $stmt->execute([$data['email']]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);
    
    if (!$user || !password_verify($data['password'], $user['password'])) {
        http_response_code(401);
        echo json_encode(['message' => 'The provided credentials are incorrect.']);
        exit();
    }
    
    unset($user['password']);
    $token = generateToken($user['id']);
    $stmt = $db->prepare("INSERT INTO personal_access_tokens (tokenable_type, tokenable_id, name, token) VALUES (?, ?, ?, ?)");
    $stmt->execute(['App\\Models\\User', $user['id'], 'auth_token', $token]);
    
    echo json_encode(['user' => $user, 'token' => $token]);
    exit();
}

$authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
$token = null;
if (str_starts_with($authHeader, 'Bearer ')) {
    $token = substr($authHeader, 7);
}
$currentUser = $token ? getUserFromToken($db, $token) : null;

if ($method === 'GET' && $uri === '/api/admin/users') {
    if (!$currentUser || $currentUser['role'] !== 'admin') {
        http_response_code(403);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }

    $stmt = $db->query("SELECT id, name, email, role, created_at, updated_at FROM users WHERE role IN ('supplier', 'cashier', 'worker') ORDER BY created_at DESC");
    echo json_encode($stmt->fetchAll(PDO::FETCH_ASSOC));
    exit();
}

if ($method === 'POST' && $uri === '/api/admin/users') {
    if (!$currentUser || $currentUser['role'] !== 'admin') {
        http_response_code(403);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }

    $data = json_decode(file_get_contents('php://input'), true);
    $allowedRoles = ['supplier', 'cashier', 'worker'];
    if (!in_array($data['role'] ?? '', $allowedRoles, true)) {
        http_response_code(422);
        echo json_encode(['message' => 'الدور المحدد غير صحيح. الأدوار المتاحة: مجهز، كاشير، عامل.']);
        exit();
    }

    $hashedPassword = password_hash($data['password'], PASSWORD_DEFAULT);
    $stmt = $db->prepare("INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)");
    $stmt->execute([$data['name'], $data['email'], $hashedPassword, $data['role']]);
    $userId = $db->lastInsertId();

    $stmt = $db->prepare("SELECT id, name, email, role, created_at, updated_at FROM users WHERE id = ?");
    $stmt->execute([$userId]);
    echo json_encode($stmt->fetch(PDO::FETCH_ASSOC));
    exit();
}

if ($method === 'GET' && $uri === '/api/suppliers') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }

    $stmt = $db->query("SELECT id, name, email, role FROM users WHERE role IN ('supplier', 'drug_store') ORDER BY name ASC");
    echo json_encode($stmt->fetchAll(PDO::FETCH_ASSOC));
    exit();
}

if ($method === 'POST' && $uri === '/api/ai/chat') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }

    $data = json_decode(file_get_contents('php://input'), true);
    $message = trim($data['message'] ?? '');
    if ($message === '') {
        http_response_code(422);
        echo json_encode(['message' => 'اكتب السؤال أولا.']);
        exit();
    }

    $words = array_values(array_filter(array_unique(preg_split('/\s+/u', $message)), fn($word) => mb_strlen(trim($word)) >= 3));
    $products = [];
    if ($words) {
        $conditions = [];
        $params = [];
        foreach ($words as $word) {
            $conditions[] = "(name LIKE ? OR scientific_name LIKE ? OR id LIKE ?)";
            $params[] = "%$word%";
            $params[] = "%$word%";
            $params[] = "%$word%";
        }
        $stmt = $db->prepare("SELECT name, scientific_name, price, quantity, expiry_date FROM products WHERE quantity > 0 AND (" . implode(' OR ', $conditions) . ") ORDER BY name LIMIT 5");
        $stmt->execute($params);
        $products = $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    $lines = [];
    if ($products) {
        $lines[] = 'لقيت مواد قريبة من سؤالك داخل المخزن:';
        foreach ($products as $product) {
            $scientific = $product['scientific_name'] ?: 'بدون اسم علمي';
            $lines[] = "- {$product['name']} ({$scientific}) | السعر: {$product['price']} | الكمية: {$product['quantity']} | الانتهاء: {$product['expiry_date']}";
        }
        $lines[] = '';
    }

    $lower = mb_strtolower($message);
    if (str_contains($lower, 'بديل') || str_contains($lower, 'alternative')) {
        $lines[] = 'للبدائل: قارن المادة الفعالة، التركيز، الشكل الدوائي، وطريقة الاستعمال. لا تعتمد على الاسم التجاري وحده.';
    } elseif (str_contains($lower, 'تداخل') || str_contains($lower, 'يتعارض') || str_contains($lower, 'interaction')) {
        $lines[] = 'للتداخلات: راجع المادة الفعالة مع أدوية الضغط، السكر، مميعات الدم، المضادات، أدوية القلب، والحمل أو الرضاعة قبل الصرف.';
    } elseif (str_contains($lower, 'جرعة') || str_contains($lower, 'dose')) {
        $lines[] = 'للجرعات: الجرعة تعتمد على العمر، الوزن، وظائف الكلى والكبد، وشدة الحالة. استخدم النشرة أو مرجع صيدلاني معتمد.';
    } elseif (!$products) {
        $lines[] = 'ما لكيت منتج مطابق بالمخزن. جرّب تكتب الاسم التجاري، المادة الفعالة، أو رقم المنتج حتى أبحث بدقة أكثر.';
    } else {
        $lines[] = 'هذه النتائج من بيانات المخزن الحالية. أرسل سؤالا أدق إذا تريد بديل، تداخل، جرعة عامة، سعر، أو انتهاء.';
    }
    $lines[] = '';
    $lines[] = 'تنبيه: هذا رد محلي مجاني من النظام وليس تشخيصا طبيا.';

    echo json_encode(['success' => true, 'response' => implode("\n", $lines), 'source' => 'local']);
    exit();
}

if ($method === 'GET' && $uri === '/api/products') {
    if ($currentUser && $currentUser['role'] === 'drug_store') {
        $stmt = $db->prepare("SELECT p.*, u.name as user_name FROM products p JOIN users u ON p.user_id = u.id WHERE p.user_id = ? ORDER BY p.created_at DESC");
        $stmt->execute([$currentUser['id']]);
    } else {
        $stmt = $db->query("SELECT p.*, u.name as user_name FROM products p JOIN users u ON p.user_id = u.id WHERE p.quantity > 0");
    }
    $products = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode(array_map(function($p) {
        return [
            'id' => $p['id'],
            'user_id' => $p['user_id'],
            'name' => $p['name'],
            'scientific_name' => $p['scientific_name'],
            'price' => (float)$p['price'],
            'quantity' => (int)$p['quantity'],
            'expiry_date' => $p['expiry_date'],
            'bonus_quantity' => (int)$p['bonus_quantity'],
            'bonus_threshold' => (int)$p['bonus_threshold'],
            'user' => ['name' => $p['user_name']]
        ];
    }, $products));
    exit();
}

if ($method === 'GET' && $uri === '/api/products/expiring-soon') {
    $sixMonths = date('Y-m-d', strtotime('+6 months'));
    $stmt = $db->prepare("SELECT p.*, u.name as user_name FROM products p JOIN users u ON p.user_id = u.id WHERE p.expiry_date <= ? AND p.expiry_date > DATE('now') AND p.quantity > 0");
    $stmt->execute([$sixMonths]);
    $products = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode(array_map(function($p) {
        return [
            'id' => $p['id'],
            'user_id' => $p['user_id'],
            'name' => $p['name'],
            'scientific_name' => $p['scientific_name'],
            'price' => (float)$p['price'],
            'quantity' => (int)$p['quantity'],
            'expiry_date' => $p['expiry_date'],
            'bonus_quantity' => (int)$p['bonus_quantity'],
            'bonus_threshold' => (int)$p['bonus_threshold'],
            'user' => ['name' => $p['user_name']]
        ];
    }, $products));
    exit();
}

if ($method === 'POST' && $uri === '/api/products') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $data = json_decode(file_get_contents('php://input'), true);
    $stmt = $db->prepare("INSERT INTO products (user_id, name, scientific_name, price, quantity, expiry_date, bonus_quantity, bonus_threshold) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    $stmt->execute([
        $currentUser['id'],
        $data['name'],
        $data['scientific_name'],
        $data['price'],
        $data['quantity'],
        $data['expiry_date'],
        $data['bonus_quantity'] ?? 0,
        $data['bonus_threshold'] ?? 0
    ]);
    $productId = $db->lastInsertId();
    $stmt = $db->prepare("SELECT * FROM products WHERE id = ?");
    $stmt->execute([$productId]);
    echo json_encode($stmt->fetch(PDO::FETCH_ASSOC));
    exit();
}

if ($method === 'GET' && $uri === '/api/orders') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("SELECT o.*, p.name as pharmacy_name, s.name as supplier_name, c.name as cashier_name
        FROM orders o
        JOIN users p ON o.pharmacy_id = p.id
        LEFT JOIN users s ON o.supplier_id = s.id
        LEFT JOIN users c ON o.cashier_id = c.id
        WHERE o.drug_store_id = ? OR o.supplier_id = ? OR o.cashier_id = ?
        ORDER BY o.created_at DESC");
    $stmt->execute([$currentUser['id'], $currentUser['id'], $currentUser['id']]);
    $orders = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    $result = [];
    foreach ($orders as $order) {
        $stmt = $db->prepare("SELECT oi.*, pr.name as product_name FROM order_items oi JOIN products pr ON oi.product_id = pr.id WHERE oi.order_id = ?");
        $stmt->execute([$order['id']]);
        $items = $stmt->fetchAll(PDO::FETCH_ASSOC);
        $result[] = [
            'id' => $order['id'],
            'pharmacy_id' => $order['pharmacy_id'],
            'drug_store_id' => $order['drug_store_id'],
            'total_amount' => (float)$order['total_amount'],
            'status' => $order['status'],
            'pharmacy' => ['name' => $order['pharmacy_name']],
            'supplier' => $order['supplier_name'] ? ['name' => $order['supplier_name']] : null,
            'cashier' => $order['cashier_name'] ? ['name' => $order['cashier_name']] : null,
            'order_items' => array_map(function($i) {
                return [
                    'id' => $i['id'],
                    'product_id' => $i['product_id'],
                    'quantity' => (int)$i['quantity'],
                    'price' => (float)$i['price'],
                    'is_bonus' => (bool)$i['is_bonus'],
                    'product' => ['name' => $i['product_name']]
                ];
            }, $items)
        ];
    }
    echo json_encode($result);
    exit();
}

if ($method === 'POST' && $uri === '/api/orders') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $data = json_decode(file_get_contents('php://input'), true);
    if (($currentUser['role'] ?? '') === 'cashier' && empty($data['supplier_id'])) {
        http_response_code(422);
        echo json_encode(['message' => 'يجب اختيار المجهز قبل إنشاء الطلبية.']);
        exit();
    }

    if (!empty($data['supplier_id'])) {
        $supplierCheck = $db->prepare("SELECT id FROM users WHERE id = ? AND role IN ('supplier', 'drug_store')");
        $supplierCheck->execute([$data['supplier_id']]);
        if (!$supplierCheck->fetch(PDO::FETCH_ASSOC)) {
            http_response_code(422);
            echo json_encode(['message' => 'المستخدم المحدد ليس مجهزا.']);
            exit();
        }
    }
    
    $db->beginTransaction();
    try {
        $totalAmount = 0;
        $drugStoreId = null;
        
        foreach ($data['items'] as $item) {
            $stmt = $db->prepare("SELECT * FROM products WHERE id = ?");
            $stmt->execute([$item['product_id']]);
            $product = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$product) {
                throw new Exception('Product not found');
            }
            if ($product['quantity'] < $item['quantity']) {
                throw new Exception("Insufficient stock for product: {$product['name']}");
            }
            if ($drugStoreId === null) {
                $drugStoreId = $product['user_id'];
            } elseif ($drugStoreId !== $product['user_id']) {
                throw new Exception('All products must be from the same drug store');
            }
            $totalAmount += $product['price'] * $item['quantity'];
        }
        
        $supplierId = $data['supplier_id'] ?? $drugStoreId;
        $cashierId = (($currentUser['role'] ?? '') === 'cashier') ? $currentUser['id'] : null;
        $stmt = $db->prepare("INSERT INTO orders (pharmacy_id, drug_store_id, supplier_id, cashier_id, total_amount, status) VALUES (?, ?, ?, ?, ?, 'pending')");
        $stmt->execute([$currentUser['id'], $drugStoreId, $supplierId, $cashierId, $totalAmount]);
        $orderId = $db->lastInsertId();
        
        foreach ($data['items'] as $item) {
            $stmt = $db->prepare("SELECT * FROM products WHERE id = ?");
            $stmt->execute([$item['product_id']]);
            $product = $stmt->fetch(PDO::FETCH_ASSOC);
            
            $stmt = $db->prepare("INSERT INTO order_items (order_id, product_id, quantity, price, is_bonus) VALUES (?, ?, ?, ?, 0)");
            $stmt->execute([$orderId, $item['product_id'], $item['quantity'], $product['price']]);
            
            $stmt = $db->prepare("UPDATE products SET quantity = quantity - ? WHERE id = ?");
            $stmt->execute([$item['quantity'], $item['product_id']]);
            
            if ($product['bonus_threshold'] > 0 && $product['bonus_quantity'] > 0) {
                if ($item['quantity'] >= $product['bonus_threshold']) {
                    $bonusCount = floor($item['quantity'] / $product['bonus_threshold']) * $product['bonus_quantity'];
                    if ($bonusCount > 0 && $product['quantity'] >= $bonusCount) {
                        $stmt = $db->prepare("INSERT INTO order_items (order_id, product_id, quantity, price, is_bonus) VALUES (?, ?, ?, 0, 1)");
                        $stmt->execute([$orderId, $item['product_id'], $bonusCount]);
                        $stmt = $db->prepare("UPDATE products SET quantity = quantity - ? WHERE id = ?");
                        $stmt->execute([$bonusCount, $item['product_id']]);
                    }
                }
            }
        }
        
        $db->commit();
        
        $stmt = $db->prepare("SELECT * FROM orders WHERE id = ?");
        $stmt->execute([$orderId]);
        $order = $stmt->fetch(PDO::FETCH_ASSOC);
        
        $stmt = $db->prepare("SELECT oi.*, pr.name as product_name FROM order_items oi JOIN products pr ON oi.product_id = pr.id WHERE oi.order_id = ?");
        $stmt->execute([$orderId]);
        $items = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        echo json_encode([
            'id' => $order['id'],
            'pharmacy_id' => $order['pharmacy_id'],
            'drug_store_id' => $order['drug_store_id'],
            'supplier_id' => $order['supplier_id'],
            'cashier_id' => $order['cashier_id'],
            'total_amount' => (float)$order['total_amount'],
            'status' => $order['status'],
            'order_items' => array_map(function($i) {
                return [
                    'id' => $i['id'],
                    'product_id' => $i['product_id'],
                    'quantity' => (int)$i['quantity'],
                    'price' => (float)$i['price'],
                    'is_bonus' => (bool)$i['is_bonus'],
                    'product' => ['name' => $i['product_name']]
                ];
            }, $items)
        ]);
    } catch (Exception $e) {
        $db->rollBack();
        http_response_code(400);
        echo json_encode(['message' => $e->getMessage()]);
    }
    exit();
}

if ($method === 'GET' && $uri === '/api/supplier/orders') {
    if (!$currentUser || !in_array($currentUser['role'], ['supplier', 'drug_store'], true)) {
        http_response_code(403);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }

    $stmt = $db->prepare("SELECT o.*, p.name as pharmacy_name, c.name as cashier_name
        FROM orders o
        JOIN users p ON o.pharmacy_id = p.id
        LEFT JOIN users c ON o.cashier_id = c.id
        WHERE o.supplier_id = ?
        ORDER BY o.created_at DESC");
    $stmt->execute([$currentUser['id']]);
    $orders = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $result = [];
    foreach ($orders as $order) {
        $itemsStmt = $db->prepare("SELECT oi.*, pr.name as product_name FROM order_items oi JOIN products pr ON oi.product_id = pr.id WHERE oi.order_id = ?");
        $itemsStmt->execute([$order['id']]);
        $items = $itemsStmt->fetchAll(PDO::FETCH_ASSOC);
        $result[] = [
            'id' => $order['id'],
            'pharmacy_id' => $order['pharmacy_id'],
            'drug_store_id' => $order['drug_store_id'],
            'supplier_id' => $order['supplier_id'],
            'cashier_id' => $order['cashier_id'],
            'total_amount' => (float)$order['total_amount'],
            'status' => $order['status'],
            'supplier_started_at' => $order['supplier_started_at'],
            'supplier_completed_at' => $order['supplier_completed_at'],
            'pharmacy' => ['name' => $order['pharmacy_name']],
            'cashier' => $order['cashier_name'] ? ['name' => $order['cashier_name']] : null,
            'order_items' => array_map(function($i) {
                return [
                    'id' => $i['id'],
                    'product_id' => $i['product_id'],
                    'quantity' => (int)$i['quantity'],
                    'price' => (float)$i['price'],
                    'is_bonus' => (bool)$i['is_bonus'],
                    'is_prepared' => (bool)$i['is_prepared'],
                    'product' => ['name' => $i['product_name']]
                ];
            }, $items)
        ];
    }

    echo json_encode($result);
    exit();
}

if ($method === 'GET' && $uri === '/api/supplier/stats') {
    if (!$currentUser || !in_array($currentUser['role'], ['supplier', 'drug_store'], true)) {
        http_response_code(403);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }

    $active = $db->prepare("SELECT COUNT(*) FROM orders WHERE supplier_id = ? AND status IN ('pending', 'preparing')");
    $active->execute([$currentUser['id']]);
    $activeCount = (int)$active->fetchColumn();
    $completed = $db->prepare("SELECT COUNT(*) FROM orders WHERE supplier_id = ? AND status = 'completed'");
    $completed->execute([$currentUser['id']]);
    $completedCount = (int)$completed->fetchColumn();

    echo json_encode([
        'active_count' => $activeCount,
        'completed_count' => $completedCount,
        'has_active_order' => $activeCount > 0,
    ]);
    exit();
}

if ($method === 'PATCH' && preg_match('#^/api/supplier/orders/(\d+)/start$#', $uri, $matches)) {
    if (!$currentUser || !in_array($currentUser['role'], ['supplier', 'drug_store'], true)) {
        http_response_code(403);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }

    $stmt = $db->prepare("UPDATE orders SET status = 'preparing', supplier_started_at = COALESCE(supplier_started_at, CURRENT_TIMESTAMP), updated_at = CURRENT_TIMESTAMP WHERE id = ? AND supplier_id = ?");
    $stmt->execute([$matches[1], $currentUser['id']]);
    echo json_encode(['success' => true]);
    exit();
}

if ($method === 'PATCH' && preg_match('#^/api/supplier/orders/(\d+)/complete$#', $uri, $matches)) {
    if (!$currentUser || !in_array($currentUser['role'], ['supplier', 'drug_store'], true)) {
        http_response_code(403);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }

    $stmt = $db->prepare("UPDATE orders SET status = 'completed', supplier_completed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND supplier_id = ?");
    $stmt->execute([$matches[1], $currentUser['id']]);
    echo json_encode(['success' => true]);
    exit();
}

if ($method === 'PATCH' && preg_match('#^/api/supplier/order-items/(\d+)/toggle$#', $uri, $matches)) {
    if (!$currentUser || !in_array($currentUser['role'], ['supplier', 'drug_store'], true)) {
        http_response_code(403);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }

    $stmt = $db->prepare("UPDATE order_items SET is_prepared = CASE WHEN is_prepared = 1 THEN 0 ELSE 1 END WHERE id = ? AND order_id IN (SELECT id FROM orders WHERE supplier_id = ?)");
    $stmt->execute([$matches[1], $currentUser['id']]);
    echo json_encode(['success' => true]);
    exit();
}

if ($method === 'POST' && $uri === '/api/image-order/upload') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    
    $stmt = $db->query("SELECT p.*, u.name as user_name FROM products p JOIN users u ON p.user_id = u.id WHERE p.quantity > 0 LIMIT 5");
    $products = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    echo json_encode([
        'success' => true,
        'products' => array_map(function($p) {
            return [
                'id' => $p['id'],
                'user_id' => $p['user_id'],
                'name' => $p['name'],
                'scientific_name' => $p['scientific_name'],
                'price' => (float)$p['price'],
                'quantity' => (int)$p['quantity'],
                'expiry_date' => $p['expiry_date'],
                'bonus_quantity' => (int)$p['bonus_quantity'],
                'bonus_threshold' => (int)$p['bonus_threshold'],
                'user' => ['name' => $p['user_name']]
            ];
        }, $products),
        'message' => 'Mock OCR extraction successful!'
    ]);
    exit();
}

if ($method === 'POST' && $uri === '/api/pos/scan') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $data = json_decode(file_get_contents('php://input'), true);
    $barcode = $data['barcode'];
    $stmt = $db->prepare("SELECT p.*, u.name as user_name FROM products p JOIN users u ON p.user_id = u.id WHERE p.id = ? OR p.name LIKE ? LIMIT 1");
    $stmt->execute([$barcode, "%$barcode%"]);
    $product = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$product) {
        http_response_code(404);
        echo json_encode(['success' => false, 'message' => 'Product not found']);
        exit();
    }
    echo json_encode([
        'success' => true,
        'product' => [
            'id' => $product['id'],
            'user_id' => $product['user_id'],
            'name' => $product['name'],
            'scientific_name' => $product['scientific_name'],
            'price' => (float)$product['price'],
            'quantity' => (int)$product['quantity'],
            'expiry_date' => $product['expiry_date'],
            'user' => ['name' => $product['user_name']]
        ]
    ]);
    exit();
}

if ($method === 'GET' && $uri === '/api/marketplace/listings') {
    $search = $_GET['search'] ?? '';
    $priceMin = $_GET['price_min'] ?? null;
    $priceMax = $_GET['price_max'] ?? null;

    $sql = "SELECT ml.*, p.name, p.scientific_name, p.expiry_date, u.name as makhkhir_name 
            FROM marketplace_listings ml 
            JOIN products p ON ml.product_id = p.id 
            JOIN users u ON ml.makhkhir_id = u.id 
            WHERE ml.quantity_for_sale > 0";
    $params = [];

    if ($search) {
        $sql .= " AND (p.name LIKE ? OR p.scientific_name LIKE ?)";
        $params[] = "%$search%";
        $params[] = "%$search%";
    }
    if ($priceMin !== null) {
        $sql .= " AND ml.marketplace_price >= ?";
        $params[] = $priceMin;
    }
    if ($priceMax !== null) {
        $sql .= " AND ml.marketplace_price <= ?";
        $params[] = $priceMax;
    }
    $sql .= " ORDER BY ml.created_at DESC";

    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    $listings = $stmt->fetchAll(PDO::FETCH_ASSOC);

    echo json_encode(array_map(function($l) {
        return [
            'id' => $l['id'],
            'makhkhir_id' => $l['makhkhir_id'],
            'product_id' => $l['product_id'],
            'marketplace_price' => (float)$l['marketplace_price'],
            'quantity_for_sale' => (int)$l['quantity_for_sale'],
            'bonus_quantity' => (int)$l['bonus_quantity'],
            'description' => $l['description'],
            'product' => [
                'name' => $l['name'],
                'scientific_name' => $l['scientific_name'],
                'expiry_date' => $l['expiry_date']
            ],
            'makhkhir' => ['name' => $l['makhkhir_name']]
        ];
    }, $listings));
    exit();
}

if ($method === 'GET' && $uri === '/api/marketplace/my-listings') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("SELECT ml.*, p.name, p.scientific_name 
                         FROM marketplace_listings ml 
                         JOIN products p ON ml.product_id = p.id 
                         WHERE ml.makhkhir_id = ? 
                         ORDER BY ml.created_at DESC");
    $stmt->execute([$currentUser['id']]);
    $listings = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode(array_map(function($l) {
        return [
            'id' => $l['id'],
            'makhkhir_id' => $l['makhkhir_id'],
            'product_id' => $l['product_id'],
            'marketplace_price' => (float)$l['marketplace_price'],
            'quantity_for_sale' => (int)$l['quantity_for_sale'],
            'bonus_quantity' => (int)$l['bonus_quantity'],
            'description' => $l['description'],
            'product' => [
                'name' => $l['name'],
                'scientific_name' => $l['scientific_name']
            ]
        ];
    }, $listings));
    exit();
}

if ($method === 'POST' && $uri === '/api/marketplace/listings') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $data = json_decode(file_get_contents('php://input'), true);
    $stmt = $db->prepare("INSERT INTO marketplace_listings (makhkhir_id, product_id, marketplace_price, quantity_for_sale, bonus_quantity, description) VALUES (?, ?, ?, ?, ?, ?)");
    $stmt->execute([
        $currentUser['id'],
        $data['product_id'],
        $data['marketplace_price'],
        $data['quantity_for_sale'],
        $data['bonus_quantity'] ?? 0,
        $data['description'] ?? null
    ]);
    $listingId = $db->lastInsertId();
    $stmt = $db->prepare("SELECT ml.*, p.name, p.scientific_name 
                         FROM marketplace_listings ml 
                         JOIN products p ON ml.product_id = p.id 
                         WHERE ml.id = ?");
    $stmt->execute([$listingId]);
    $listing = $stmt->fetch(PDO::FETCH_ASSOC);
    echo json_encode([
        'id' => $listing['id'],
        'makhkhir_id' => $listing['makhkhir_id'],
        'product_id' => $listing['product_id'],
        'marketplace_price' => (float)$listing['marketplace_price'],
        'quantity_for_sale' => (int)$listing['quantity_for_sale'],
        'bonus_quantity' => (int)$listing['bonus_quantity'],
        'description' => $listing['description'],
        'product' => [
            'name' => $listing['name'],
            'scientific_name' => $listing['scientific_name']
        ]
    ]);
    exit();
}

if ($method === 'PUT' && preg_match('#^/api/marketplace/listings/(\d+)$#', $uri, $matches)) {
    $id = $matches[1];
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("SELECT * FROM marketplace_listings WHERE id = ?");
    $stmt->execute([$id]);
    $listing = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$listing) {
        http_response_code(404);
        echo json_encode(['message' => 'Not Found']);
        exit();
    }
    if ($listing['makhkhir_id'] != $currentUser['id']) {
        http_response_code(403);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $data = json_decode(file_get_contents('php://input'), true);
    $stmt = $db->prepare("UPDATE marketplace_listings 
                         SET marketplace_price = COALESCE(?, marketplace_price), 
                             quantity_for_sale = COALESCE(?, quantity_for_sale), 
                             bonus_quantity = COALESCE(?, bonus_quantity), 
                             description = ? 
                         WHERE id = ?");
    $stmt->execute([
        $data['marketplace_price'] ?? null,
        $data['quantity_for_sale'] ?? null,
        $data['bonus_quantity'] ?? null,
        $data['description'] ?? $listing['description'],
        $id
    ]);
    $stmt = $db->prepare("SELECT ml.*, p.name, p.scientific_name 
                         FROM marketplace_listings ml 
                         JOIN products p ON ml.product_id = p.id 
                         WHERE ml.id = ?");
    $stmt->execute([$id]);
    $updated = $stmt->fetch(PDO::FETCH_ASSOC);
    echo json_encode([
        'id' => $updated['id'],
        'makhkhir_id' => $updated['makhkhir_id'],
        'product_id' => $updated['product_id'],
        'marketplace_price' => (float)$updated['marketplace_price'],
        'quantity_for_sale' => (int)$updated['quantity_for_sale'],
        'bonus_quantity' => (int)$updated['bonus_quantity'],
        'description' => $updated['description'],
        'product' => [
            'name' => $updated['name'],
            'scientific_name' => $updated['scientific_name']
        ]
    ]);
    exit();
}

if ($method === 'DELETE' && preg_match('#^/api/marketplace/listings/(\d+)$#', $uri, $matches)) {
    $id = $matches[1];
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("SELECT * FROM marketplace_listings WHERE id = ?");
    $stmt->execute([$id]);
    $listing = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$listing) {
        http_response_code(404);
        echo json_encode(['message' => 'Not Found']);
        exit();
    }
    if ($listing['makhkhir_id'] != $currentUser['id']) {
        http_response_code(403);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("DELETE FROM marketplace_listings WHERE id = ?");
    $stmt->execute([$id]);
    echo json_encode(['message' => 'Listing deleted']);
    exit();
}

if ($method === 'GET' && $uri === '/api/clients') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("SELECT * FROM clients WHERE user_id = ? ORDER BY created_at DESC");
    $stmt->execute([$currentUser['id']]);
    $clients = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode(array_map(function($c) {
        return [
            'id' => $c['id'],
            'user_id' => $c['user_id'],
            'name' => $c['name'],
            'email' => $c['email'],
            'phone' => $c['phone'],
            'balance_due' => (float)$c['balance_due'],
            'notes' => $c['notes']
        ];
    }, $clients));
    exit();
}

if ($method === 'POST' && $uri === '/api/clients') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $data = json_decode(file_get_contents('php://input'), true);
    $stmt = $db->prepare("INSERT INTO clients (user_id, name, email, phone, balance_due, notes) VALUES (?, ?, ?, ?, ?, ?)");
    $stmt->execute([
        $currentUser['id'],
        $data['name'],
        $data['email'] ?? null,
        $data['phone'] ?? null,
        $data['balance_due'] ?? 0,
        $data['notes'] ?? null
    ]);
    $clientId = $db->lastInsertId();
    $stmt = $db->prepare("SELECT * FROM clients WHERE id = ?");
    $stmt->execute([$clientId]);
    $client = $stmt->fetch(PDO::FETCH_ASSOC);
    echo json_encode([
        'id' => $client['id'],
        'user_id' => $client['user_id'],
        'name' => $client['name'],
        'email' => $client['email'],
        'phone' => $client['phone'],
        'balance_due' => (float)$client['balance_due'],
        'notes' => $client['notes']
    ]);
    exit();
}

if ($method === 'PUT' && preg_match('#^/api/clients/(\d+)$#', $uri, $matches)) {
    $id = $matches[1];
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("SELECT * FROM clients WHERE id = ?");
    $stmt->execute([$id]);
    $client = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$client) {
        http_response_code(404);
        echo json_encode(['message' => 'Not Found']);
        exit();
    }
    if ($client['user_id'] != $currentUser['id']) {
        http_response_code(403);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $data = json_decode(file_get_contents('php://input'), true);
    $stmt = $db->prepare("UPDATE clients 
                         SET name = COALESCE(?, name), 
                             email = ?, 
                             phone = ?, 
                             balance_due = COALESCE(?, balance_due), 
                             notes = ? 
                         WHERE id = ?");
    $stmt->execute([
        $data['name'] ?? null,
        $data['email'] ?? $client['email'],
        $data['phone'] ?? $client['phone'],
        $data['balance_due'] ?? null,
        $data['notes'] ?? $client['notes'],
        $id
    ]);
    $stmt = $db->prepare("SELECT * FROM clients WHERE id = ?");
    $stmt->execute([$id]);
    $updated = $stmt->fetch(PDO::FETCH_ASSOC);
    echo json_encode([
        'id' => $updated['id'],
        'user_id' => $updated['user_id'],
        'name' => $updated['name'],
        'email' => $updated['email'],
        'phone' => $updated['phone'],
        'balance_due' => (float)$updated['balance_due'],
        'notes' => $updated['notes']
    ]);
    exit();
}

if ($method === 'DELETE' && preg_match('#^/api/clients/(\d+)$#', $uri, $matches)) {
    $id = $matches[1];
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("SELECT * FROM clients WHERE id = ?");
    $stmt->execute([$id]);
    $client = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$client) {
        http_response_code(404);
        echo json_encode(['message' => 'Not Found']);
        exit();
    }
    if ($client['user_id'] != $currentUser['id']) {
        http_response_code(403);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("DELETE FROM clients WHERE id = ?");
    $stmt->execute([$id]);
    echo json_encode(['message' => 'Client deleted']);
    exit();
}

// Preparers
if ($method === 'GET' && $uri === '/api/preparers') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("SELECT * FROM preparers WHERE user_id = ? ORDER BY created_at DESC");
    $stmt->execute([$currentUser['id']]);
    $preparers = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode($preparers);
    exit();
}

if ($method === 'POST' && $uri === '/api/preparers') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $data = json_decode(file_get_contents('php://input'), true);
    $stmt = $db->prepare("INSERT INTO preparers (user_id, name, phone) VALUES (?, ?, ?)");
    $stmt->execute([
        $currentUser['id'],
        $data['name'],
        $data['phone'] ?? null
    ]);
    $preparerId = $db->lastInsertId();
    $stmt = $db->prepare("SELECT * FROM preparers WHERE id = ?");
    $stmt->execute([$preparerId]);
    echo json_encode($stmt->fetch(PDO::FETCH_ASSOC));
    exit();
}

if ($method === 'PUT' && preg_match('#^/api/preparers/(\d+)$#', $uri, $matches)) {
    $id = $matches[1];
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("SELECT * FROM preparers WHERE id = ?");
    $stmt->execute([$id]);
    $preparer = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$preparer) {
        http_response_code(404);
        echo json_encode(['message' => 'Not Found']);
        exit();
    }
    if ($preparer['user_id'] != $currentUser['id']) {
        http_response_code(403);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $data = json_decode(file_get_contents('php://input'), true);
    $stmt = $db->prepare("UPDATE preparers 
                         SET name = COALESCE(?, name), 
                             phone = ? 
                         WHERE id = ?");
    $stmt->execute([
        $data['name'] ?? null,
        $data['phone'] ?? $preparer['phone'],
        $id
    ]);
    $stmt = $db->prepare("SELECT * FROM preparers WHERE id = ?");
    $stmt->execute([$id]);
    echo json_encode($stmt->fetch(PDO::FETCH_ASSOC));
    exit();
}

if ($method === 'DELETE' && preg_match('#^/api/preparers/(\d+)$#', $uri, $matches)) {
    $id = $matches[1];
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("SELECT * FROM preparers WHERE id = ?");
    $stmt->execute([$id]);
    $preparer = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$preparer) {
        http_response_code(404);
        echo json_encode(['message' => 'Not Found']);
        exit();
    }
    if ($preparer['user_id'] != $currentUser['id']) {
        http_response_code(403);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("DELETE FROM preparers WHERE id = ?");
    $stmt->execute([$id]);
    echo json_encode(['message' => 'Preparer deleted']);
    exit();
}

// Products: Get, Update, Delete by ID
if ($method === 'GET' && preg_match('#^/api/products/(\d+)$#', $uri, $matches)) {
    $id = $matches[1];
    $stmt = $db->prepare("SELECT * FROM products WHERE id = ?");
    $stmt->execute([$id]);
    $product = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$product) {
        http_response_code(404);
        echo json_encode(['message' => 'Not Found']);
        exit();
    }
    echo json_encode($product);
    exit();
}

if ($method === 'PUT' && preg_match('#^/api/products/(\d+)$#', $uri, $matches)) {
    $id = $matches[1];
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("SELECT * FROM products WHERE id = ?");
    $stmt->execute([$id]);
    $product = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$product) {
        http_response_code(404);
        echo json_encode(['message' => 'Not Found']);
        exit();
    }
    if ($product['user_id'] != $currentUser['id']) {
        http_response_code(403);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $data = json_decode(file_get_contents('php://input'), true);
    $stmt = $db->prepare("UPDATE products 
                         SET name = COALESCE(?, name), 
                             scientific_name = COALESCE(?, scientific_name), 
                             price = COALESCE(?, price), 
                             quantity = COALESCE(?, quantity), 
                             expiry_date = COALESCE(?, expiry_date), 
                             bonus_quantity = COALESCE(?, bonus_quantity), 
                             bonus_threshold = COALESCE(?, bonus_threshold),
                             updated_at = CURRENT_TIMESTAMP
                         WHERE id = ?");
    $stmt->execute([
        $data['name'] ?? null,
        $data['scientific_name'] ?? null,
        $data['price'] ?? null,
        $data['quantity'] ?? null,
        $data['expiry_date'] ?? null,
        $data['bonus_quantity'] ?? null,
        $data['bonus_threshold'] ?? null,
        $id
    ]);
    $stmt = $db->prepare("SELECT * FROM products WHERE id = ?");
    $stmt->execute([$id]);
    echo json_encode($stmt->fetch(PDO::FETCH_ASSOC));
    exit();
}

if ($method === 'DELETE' && preg_match('#^/api/products/(\d+)$#', $uri, $matches)) {
    $id = $matches[1];
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("SELECT * FROM products WHERE id = ?");
    $stmt->execute([$id]);
    $product = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$product) {
        http_response_code(404);
        echo json_encode(['message' => 'Not Found']);
        exit();
    }
    if ($product['user_id'] != $currentUser['id']) {
        http_response_code(403);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("DELETE FROM products WHERE id = ?");
    $stmt->execute([$id]);
    echo json_encode(['message' => 'Product deleted']);
    exit();
}

// Update user store settings
if ($method === 'PUT' && $uri === '/api/user/update-store') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $data = json_decode(file_get_contents('php://input'), true);
    $stmt = $db->prepare("UPDATE users 
                         SET store_name = COALESCE(?, store_name), 
                             store_color = COALESCE(?, store_color), 
                             min_order_amount = COALESCE(?, min_order_amount), 
                             store_banner_url = COALESCE(?, store_banner_url),
                             updated_at = CURRENT_TIMESTAMP
                         WHERE id = ?");
    $stmt->execute([
        $data['store_name'] ?? null,
        $data['store_color'] ?? null,
        $data['min_order_amount'] ?? null,
        $data['store_banner_url'] ?? null,
        $currentUser['id']
    ]);
    $stmt = $db->prepare("SELECT * FROM users WHERE id = ?");
    $stmt->execute([$currentUser['id']]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);
    unset($user['password']);
    echo json_encode($user);
    exit();
}

// Updated orders with preparer
if ($method === 'GET' && $uri === '/api/orders') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $sql = "SELECT o.*, p.name as pharmacy_name, pr.name as preparer_name 
            FROM orders o 
            JOIN users p ON o.pharmacy_id = p.id 
            LEFT JOIN preparers pr ON o.preparer_id = pr.id 
            WHERE o.drug_store_id = ? ORDER BY o.created_at DESC";
    $stmt = $db->prepare($sql);
    $stmt->execute([$currentUser['id']]);
    $orders = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    $result = [];
    foreach ($orders as $order) {
        $stmt = $db->prepare("SELECT oi.*, pr.name as product_name FROM order_items oi JOIN products pr ON oi.product_id = pr.id WHERE oi.order_id = ?");
        $stmt->execute([$order['id']]);
        $items = $stmt->fetchAll(PDO::FETCH_ASSOC);
        $result[] = [
            'id' => $order['id'],
            'pharmacy_id' => $order['pharmacy_id'],
            'drug_store_id' => $order['drug_store_id'],
            'preparer_id' => $order['preparer_id'],
            'customer_name' => $order['customer_name'],
            'total_amount' => (float)$order['total_amount'],
            'status' => $order['status'],
            'pharmacy' => ['name' => $order['pharmacy_name']],
            'preparer' => $order['preparer_name'] ? ['name' => $order['preparer_name']] : null,
            'order_items' => array_map(function($i) {
                return [
                    'id' => $i['id'],
                    'product_id' => $i['product_id'],
                    'quantity' => (int)$i['quantity'],
                    'price' => (float)$i['price'],
                    'is_bonus' => (bool)$i['is_bonus'],
                    'product' => ['name' => $i['product_name']]
                ];
            }, $items)
        ];
    }
    echo json_encode($result);
    exit();
}

if ($method === 'POST' && $uri === '/api/orders') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $data = json_decode(file_get_contents('php://input'), true);
    
    $db->beginTransaction();
    try {
        $totalAmount = 0;
        $drugStoreId = null;
        
        foreach ($data['items'] as $item) {
            $stmt = $db->prepare("SELECT * FROM products WHERE id = ?");
            $stmt->execute([$item['product_id']]);
            $product = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$product) {
                throw new Exception('Product not found');
            }
            if ($product['quantity'] < $item['quantity']) {
                throw new Exception("Insufficient stock for product: {$product['name']}");
            }
            if ($drugStoreId === null) {
                $drugStoreId = $product['user_id'];
            } elseif ($drugStoreId !== $product['user_id']) {
                throw new Exception('All products must be from the same drug store');
            }
            $totalAmount += $product['price'] * $item['quantity'];
        }
        
        $stmt = $db->prepare("INSERT INTO orders (pharmacy_id, drug_store_id, preparer_id, customer_name, total_amount, status) VALUES (?, ?, ?, ?, ?, 'pending')");
        $stmt->execute([$currentUser['id'], $drugStoreId, $data['preparer_id'] ?? null, $data['customer_name'] ?? null, $totalAmount]);
        $orderId = $db->lastInsertId();
        
        foreach ($data['items'] as $item) {
            $stmt = $db->prepare("SELECT * FROM products WHERE id = ?");
            $stmt->execute([$item['product_id']]);
            $product = $stmt->fetch(PDO::FETCH_ASSOC);
            
            $stmt = $db->prepare("INSERT INTO order_items (order_id, product_id, quantity, price, is_bonus) VALUES (?, ?, ?, ?, 0)");
            $stmt->execute([$orderId, $item['product_id'], $item['quantity'], $product['price']]);
            
            $stmt = $db->prepare("UPDATE products SET quantity = quantity - ? WHERE id = ?");
            $stmt->execute([$item['quantity'], $item['product_id']]);
            
            if ($product['bonus_threshold'] > 0 && $product['bonus_quantity'] > 0) {
                if ($item['quantity'] >= $product['bonus_threshold']) {
                    $bonusCount = floor($item['quantity'] / $product['bonus_threshold']) * $product['bonus_quantity'];
                    if ($bonusCount > 0 && $product['quantity'] >= $bonusCount) {
                        $stmt = $db->prepare("INSERT INTO order_items (order_id, product_id, quantity, price, is_bonus) VALUES (?, ?, ?, 0, 1)");
                        $stmt->execute([$orderId, $item['product_id'], $bonusCount]);
                        $stmt = $db->prepare("UPDATE products SET quantity = quantity - ? WHERE id = ?");
                        $stmt->execute([$bonusCount, $item['product_id']]);
                    }
                }
            }
        }
        
        $db->commit();
        
        $stmt = $db->prepare("SELECT o.*, pr.name as preparer_name FROM orders o LEFT JOIN preparers pr ON o.preparer_id = pr.id WHERE o.id = ?");
        $stmt->execute([$orderId]);
        $order = $stmt->fetch(PDO::FETCH_ASSOC);
        
        $stmt = $db->prepare("SELECT oi.*, pr.name as product_name FROM order_items oi JOIN products pr ON oi.product_id = pr.id WHERE oi.order_id = ?");
        $stmt->execute([$orderId]);
        $items = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        echo json_encode([
            'id' => $order['id'],
            'pharmacy_id' => $order['pharmacy_id'],
            'drug_store_id' => $order['drug_store_id'],
            'preparer_id' => $order['preparer_id'],
            'customer_name' => $order['customer_name'],
            'total_amount' => (float)$order['total_amount'],
            'status' => $order['status'],
            'preparer' => $order['preparer_name'] ? ['name' => $order['preparer_name']] : null,
            'order_items' => array_map(function($i) {
                return [
                    'id' => $i['id'],
                    'product_id' => $i['product_id'],
                    'quantity' => (int)$i['quantity'],
                    'price' => (float)$i['price'],
                    'is_bonus' => (bool)$i['is_bonus'],
                    'product' => ['name' => $i['product_name']]
                ];
            }, $items)
        ]);
    } catch (Exception $e) {
        $db->rollBack();
        http_response_code(400);
        echo json_encode(['message' => $e->getMessage()]);
    }
    exit();
}

// Returns
if ($method === 'GET' && $uri === '/api/returns') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("SELECT r.*, p.name as product_name FROM returns r JOIN products p ON r.product_id = p.id WHERE r.user_id = ? ORDER BY r.created_at DESC");
    $stmt->execute([$currentUser['id']]);
    $returns = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode(array_map(function($r) {
        return [
            'id' => $r['id'],
            'product_id' => $r['product_id'],
            'quantity' => (int)$r['quantity'],
            'reason' => $r['reason'],
            'product' => ['name' => $r['product_name']],
            'created_at' => $r['created_at']
        ];
    }, $returns));
    exit();
}

if ($method === 'POST' && $uri === '/api/returns') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $data = json_decode(file_get_contents('php://input'), true);
    $stmt = $db->prepare("INSERT INTO returns (user_id, product_id, quantity, reason) VALUES (?, ?, ?, ?)");
    $stmt->execute([
        $currentUser['id'],
        $data['product_id'],
        $data['quantity'],
        $data['reason'] ?? null
    ]);
    $returnId = $db->lastInsertId();
    $stmt = $db->prepare("SELECT r.*, p.name as product_name FROM returns r JOIN products p ON r.product_id = p.id WHERE r.id = ?");
    $stmt->execute([$returnId]);
    $return = $stmt->fetch(PDO::FETCH_ASSOC);
    echo json_encode([
        'id' => $return['id'],
        'product_id' => $return['product_id'],
        'quantity' => (int)$return['quantity'],
        'reason' => $return['reason'],
        'product' => ['name' => $return['product_name']],
        'created_at' => $return['created_at']
    ]);
    exit();
}

// Warranties
if ($method === 'GET' && $uri === '/api/warranties') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $stmt = $db->prepare("SELECT w.*, p.name as product_name FROM warranties w JOIN products p ON w.product_id = p.id WHERE w.user_id = ? ORDER BY w.created_at DESC");
    $stmt->execute([$currentUser['id']]);
    $warranties = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode(array_map(function($w) {
        return [
            'id' => $w['id'],
            'product_id' => $w['product_id'],
            'client_name' => $w['client_name'],
            'phone' => $w['phone'],
            'expiry_date' => $w['expiry_date'],
            'notes' => $w['notes'],
            'product' => ['name' => $w['product_name']],
            'created_at' => $w['created_at']
        ];
    }, $warranties));
    exit();
}

if ($method === 'POST' && $uri === '/api/warranties') {
    if (!$currentUser) {
        http_response_code(401);
        echo json_encode(['message' => 'Unauthorized']);
        exit();
    }
    $data = json_decode(file_get_contents('php://input'), true);
    $stmt = $db->prepare("INSERT INTO warranties (user_id, product_id, client_name, phone, expiry_date, notes) VALUES (?, ?, ?, ?, ?, ?)");
    $stmt->execute([
        $currentUser['id'],
        $data['product_id'],
        $data['client_name'] ?? null,
        $data['phone'] ?? null,
        $data['expiry_date'] ?? null,
        $data['notes'] ?? null
    ]);
    $warrantyId = $db->lastInsertId();
    $stmt = $db->prepare("SELECT w.*, p.name as product_name FROM warranties w JOIN products p ON w.product_id = p.id WHERE w.id = ?");
    $stmt->execute([$warrantyId]);
    $warranty = $stmt->fetch(PDO::FETCH_ASSOC);
    echo json_encode([
        'id' => $warranty['id'],
        'product_id' => $warranty['product_id'],
        'client_name' => $warranty['client_name'],
        'phone' => $warranty['phone'],
        'expiry_date' => $warranty['expiry_date'],
        'notes' => $warranty['notes'],
        'product' => ['name' => $warranty['product_name']],
        'created_at' => $warranty['created_at']
    ]);
    exit();
}

http_response_code(404);
echo json_encode(['message' => 'Not Found']);
