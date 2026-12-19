"""Idempotent MongoDB seed script for FreshVeg categories, products, users, and sample orders."""

from datetime import timedelta
from decimal import Decimal
from django.contrib.auth.hashers import make_password

from database.mongo import ensure_indexes, get_db, to_decimal128, utcnow


CATEGORIES_DATA = [
    {
        "name": "Leafy Vegetables",
        "description": "Crisp, nutrient-dense greens harvested early morning for maximum freshness.",
        "image": "https://images.unsplash.com/photo-1576045057995-568f588f82fb?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Root Vegetables",
        "description": "Earthy, wholesome root produce packed with natural vitamins and minerals.",
        "image": "https://images.unsplash.com/photo-1445282768818-728615cc910a?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Fresh Fruits",
        "description": "Naturally sweet, ripe farm fruits picked at peak flavor.",
        "image": "https://images.unsplash.com/photo-1610832958506-aa56368176cf?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Seasonal Vegetables",
        "description": "In-season vegetables harvested locally at peak flavor and nutrition.",
        "image": "https://images.unsplash.com/photo-1563565375-f3fdfdbefa83?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Organic Vegetables",
        "description": "Certified chemical-free produce grown with sustainable farming practices.",
        "image": "https://images.unsplash.com/photo-1459411621453-7b03977f4bfc?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Everyday Essentials",
        "description": "Daily kitchen staples for Indian curries, salads, and everyday meals.",
        "image": "https://images.unsplash.com/photo-1546094096-0df4bcaaa337?w=700&auto=format&fit=crop&q=80",
    },
]

PRODUCTS_DATA = [
    {
        "name": "Tomato",
        "category": "Everyday Essentials",
        "description": "Juicy, vine-ripened red desi tomatoes ideal for curries, gravies, and fresh salads.",
        "price": "32.00",
        "original_price": "40.00",
        "unit": "500g",
        "stock_quantity": 120,
        "is_featured": True,
        "offer_badge": "20% OFF",
        "popularity": 98,
        "image": "https://images.unsplash.com/photo-1546094096-0df4bcaaa337?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Potato",
        "category": "Root Vegetables",
        "description": "Farm-fresh, smooth-skinned potatoes perfect for roasting, mashing, and everyday cooking.",
        "price": "28.00",
        "original_price": None,
        "unit": "kg",
        "stock_quantity": 160,
        "is_featured": True,
        "offer_badge": "",
        "popularity": 95,
        "image": "https://images.unsplash.com/photo-1518977676601-b53f82aba655?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Onion",
        "category": "Everyday Essentials",
        "description": "Crisp, pungent red onions sorted and cured for rich aroma in every dish.",
        "price": "38.00",
        "original_price": "45.00",
        "unit": "kg",
        "stock_quantity": 140,
        "is_featured": True,
        "offer_badge": "15% OFF",
        "popularity": 96,
        "image": "https://images.unsplash.com/photo-1508747703725-719777637510?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Carrot",
        "category": "Root Vegetables",
        "description": "Sweet, crunchy Ooty carrots rich in beta-carotene and natural dietary fiber.",
        "price": "42.00",
        "original_price": None,
        "unit": "500g",
        "stock_quantity": 85,
        "is_featured": True,
        "offer_badge": "",
        "popularity": 88,
        "image": "https://images.unsplash.com/photo-1445282768818-728615cc910a?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Broccoli",
        "category": "Organic Vegetables",
        "description": "Tender organic green broccoli florets, hand-trimmed and chemical-free.",
        "price": "65.00",
        "original_price": "75.00",
        "unit": "piece",
        "stock_quantity": 45,
        "is_featured": True,
        "offer_badge": "ORGANIC DEAL",
        "popularity": 84,
        "image": "https://images.unsplash.com/photo-1459411621453-7b03977f4bfc?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Spinach",
        "category": "Leafy Vegetables",
        "description": "Lush green palak bunches washed and packed fresh for iron-rich meals.",
        "price": "22.00",
        "original_price": None,
        "unit": "bunch",
        "stock_quantity": 75,
        "is_featured": True,
        "offer_badge": "",
        "popularity": 90,
        "image": "https://images.unsplash.com/photo-1576045057995-568f588f82fb?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Cucumber",
        "category": "Seasonal Vegetables",
        "description": "Cool, hydrating green cucumbers with crisp crunch for salads and raita.",
        "price": "30.00",
        "original_price": None,
        "unit": "500g",
        "stock_quantity": 90,
        "is_featured": False,
        "offer_badge": "",
        "popularity": 79,
        "image": "https://images.unsplash.com/photo-1604977042946-1eecc30f269e?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Capsicum",
        "category": "Seasonal Vegetables",
        "description": "Glossy, thick-walled green bell peppers great for stir-fries, pizzas, and stuffed dishes.",
        "price": "48.00",
        "original_price": "56.00",
        "unit": "500g",
        "stock_quantity": 64,
        "is_featured": True,
        "offer_badge": "TODAY'S OFFER",
        "popularity": 82,
        "image": "https://images.unsplash.com/photo-1563565375-f3fdfdbefa83?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Cauliflower",
        "category": "Seasonal Vegetables",
        "description": "Tight, creamy-white gobhi heads free from blemishes, ideal for aloo gobhi and roasting.",
        "price": "42.00",
        "original_price": None,
        "unit": "piece",
        "stock_quantity": 52,
        "is_featured": False,
        "offer_badge": "",
        "popularity": 77,
        "image": "https://images.unsplash.com/photo-1568584711075-3d021a7c3ca3?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Cabbage",
        "category": "Leafy Vegetables",
        "description": "Compact, crisp green cabbage heads perfect for slaws, sabzi, and stir-fries.",
        "price": "35.00",
        "original_price": None,
        "unit": "piece",
        "stock_quantity": 58,
        "is_featured": False,
        "offer_badge": "",
        "popularity": 74,
        "image": "https://images.unsplash.com/photo-1594282486552-05b4d80fbb9f?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Brinjal",
        "category": "Organic Vegetables",
        "description": "Glossy purple eggplants grown without synthetic pesticides, tender and seed-light.",
        "price": "36.00",
        "original_price": None,
        "unit": "500g",
        "stock_quantity": 68,
        "is_featured": False,
        "offer_badge": "",
        "popularity": 71,
        "image": "https://images.unsplash.com/photo-1615484477778-ca3b77940c25?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Green Beans",
        "category": "Organic Vegetables",
        "description": "Crisp, stringless French beans handpicked young for sweet snap and bright color.",
        "price": "52.00",
        "original_price": "60.00",
        "unit": "500g",
        "stock_quantity": 55,
        "is_featured": False,
        "offer_badge": "13% OFF",
        "popularity": 76,
        "image": "https://images.unsplash.com/photo-1567375698348-5d9d5ae99de0?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Beetroot",
        "category": "Root Vegetables",
        "description": "Deep ruby-red beetroots packed with antioxidants, earthy sweetness, and iron.",
        "price": "40.00",
        "original_price": None,
        "unit": "500g",
        "stock_quantity": 62,
        "is_featured": False,
        "offer_badge": "",
        "popularity": 73,
        "image": "https://images.unsplash.com/photo-1593105544559-ecb03bf76f82?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Radish",
        "category": "Root Vegetables",
        "description": "Crisp, peppery mooli roots freshly pulled from local farms for parathas and salads.",
        "price": "26.00",
        "original_price": None,
        "unit": "500g",
        "stock_quantity": 70,
        "is_featured": False,
        "offer_badge": "",
        "popularity": 66,
        "image": "https://images.unsplash.com/photo-1592924357228-91a4daadcfea?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Coriander",
        "category": "Leafy Vegetables",
        "description": "Fragrant fresh dhania leaves with tender stems for chutneys and daily garnishing.",
        "price": "15.00",
        "original_price": None,
        "unit": "bunch",
        "stock_quantity": 110,
        "is_featured": False,
        "offer_badge": "",
        "popularity": 91,
        "image": "https://images.unsplash.com/photo-1588879460618-9249e7d947d1?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Mint",
        "category": "Leafy Vegetables",
        "description": "Aromatic cooling pudina bunches harvested at dawn for chutneys and refreshing drinks.",
        "price": "18.00",
        "original_price": None,
        "unit": "bunch",
        "stock_quantity": 80,
        "is_featured": False,
        "offer_badge": "",
        "popularity": 83,
        "image": "https://images.unsplash.com/photo-1628556270448-4d4e4148e1b1?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Drumstick",
        "category": "Seasonal Vegetables",
        "description": "Tender, fleshy moringa pods essential for authentic sambar, dals, and curries.",
        "price": "45.00",
        "original_price": None,
        "unit": "500g",
        "stock_quantity": 8,  # Low stock sample so Admin low-stock alerts are realistic
        "is_featured": False,
        "offer_badge": "",
        "popularity": 69,
        "image": "https://images.unsplash.com/photo-1601493700631-2b16ec4b4716?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Green Chillies",
        "category": "Everyday Essentials",
        "description": "Fiery, crisp green chillies for tempering, pickles, and everyday spice.",
        "price": "24.00",
        "original_price": None,
        "unit": "250g",
        "stock_quantity": 95,
        "is_featured": False,
        "offer_badge": "",
        "popularity": 87,
        "image": "https://images.unsplash.com/photo-1583119022894-919a68a3d0e3?w=700&auto=format&fit=crop&q=80",
    },
    {
        "name": "Fresh Fruit Basket",
        "category": "Fresh Fruits",
        "description": "Curated farm-picked seasonal fresh fruits packed with natural sweetness and vitamins.",
        "price": "149.00",
        "original_price": "180.00",
        "unit": "kg",
        "stock_quantity": 35,
        "is_featured": True,
        "offer_badge": "17% OFF",
        "popularity": 86,
        "image": "https://images.unsplash.com/photo-1610832958506-aa56368176cf?w=700&auto=format&fit=crop&q=80",
    },
]


def run_seed(force_sample_orders: bool = False):
    db = get_db()
    ensure_indexes(db)
    now = utcnow()

    # 1. Seed categories
    category_map = {}
    for cat in CATEGORIES_DATA:
        existing = db.categories.find_one({"name": cat["name"]})
        if existing:
            category_map[cat["name"]] = existing["_id"]
        else:
            res = db.categories.insert_one(
                {
                    "name": cat["name"],
                    "description": cat["description"],
                    "image": cat["image"],
                    "is_active": True,
                    "created_at": now,
                }
            )
            category_map[cat["name"]] = res.inserted_id

    # 2. Seed products
    product_map = {}
    for prod in PRODUCTS_DATA:
        existing = db.products.find_one({"name": prod["name"]})
        if existing:
            product_map[prod["name"]] = existing
            continue
        cat_id = category_map[prod["category"]]
        doc = {
            "name": prod["name"],
            "description": prod["description"],
            "category_id": cat_id,
            "price": to_decimal128(prod["price"]),
            "original_price": to_decimal128(prod["original_price"])
            if prod["original_price"]
            else None,
            "unit": prod["unit"],
            "image": prod["image"],
            "stock_quantity": prod["stock_quantity"],
            "is_available": True,
            "is_featured": prod["is_featured"],
            "offer_badge": prod["offer_badge"],
            "popularity": prod["popularity"],
            "created_at": now,
            "updated_at": now,
        }
        res = db.products.insert_one(doc)
        doc["_id"] = res.inserted_id
        product_map[prod["name"]] = doc

    # 3. Seed Admin & sample Customer accounts
    admin_user = db.users.find_one({"email": "admin@freshveg.local"})
    if not admin_user:
        db.users.insert_one(
            {
                "full_name": "FreshVeg Administrator",
                "username": "admin",
                "email": "admin@freshveg.local",
                "phone": "9876543210",
                "password_hash": make_password("Admin@1234"),
                "role": "ADMIN",
                "is_active": True,
                "created_at": now,
                "updated_at": now,
            }
        )

    customer_user = db.users.find_one({"email": "priya@freshveg.local"})
    if not customer_user:
        res = db.users.insert_one(
            {
                "full_name": "Priya Sharma",
                "username": "priya_sharma",
                "email": "priya@freshveg.local",
                "phone": "9812345678",
                "password_hash": make_password("Customer@1234"),
                "role": "CUSTOMER",
                "is_active": True,
                "created_at": now - timedelta(days=45),
                "updated_at": now,
            }
        )
        customer_id = res.inserted_id
        db.customers.insert_one(
            {
                "user_id": customer_id,
                "address": "42 Green Park Avenue, Indiranagar",
                "city": "Bengaluru",
                "state": "Karnataka",
                "pincode": "560038",
                "created_at": now - timedelta(days=45),
            }
        )
    else:
        customer_id = customer_user["_id"]

    # 4. Seed realistic historical orders if orders collection is empty
    if force_sample_orders or db.orders.count_documents({}) == 0:
        sample_orders = [
            {
                "order_number": "FV-20261015-A102F1",
                "days_ago": 62,
                "status": "Delivered",
                "payment_method": "ONLINE_SIMULATED",
                "payment_status": "PAID",
                "items": [("Tomato", 2), ("Potato", 2), ("Spinach", 3)],
            },
            {
                "order_number": "FV-20261112-B304C2",
                "days_ago": 35,
                "status": "Delivered",
                "payment_method": "COD",
                "payment_status": "PAID",
                "items": [("Onion", 2), ("Broccoli", 2), ("Carrot", 2), ("Capsicum", 1)],
            },
            {
                "order_number": "FV-20261205-C506D3",
                "days_ago": 12,
                "status": "Out for Delivery",
                "payment_method": "ONLINE_SIMULATED",
                "payment_status": "PAID",
                "items": [("Fresh Fruit Basket", 2), ("Tomato", 3), ("Coriander", 2)],
            },
            {
                "order_number": "FV-20261216-D708E4",
                "days_ago": 1,
                "status": "Pending",
                "payment_method": "COD",
                "payment_status": "PENDING",
                "items": [("Potato", 3), ("Onion", 2), ("Green Chillies", 1)],
            },
        ]

        for idx, spec in enumerate(sample_orders):
            if db.orders.find_one({"order_number": spec["order_number"]}):
                continue
            order_items = []
            subtotal = Decimal("0.00")
            for pname, qty in spec["items"]:
                p = product_map.get(pname)
                if not p:
                    continue
                unit_price = Decimal(str(p["price"].to_decimal()))
                line_total = unit_price * qty
                subtotal += line_total
                order_items.append(
                    {
                        "product_id": p["_id"],
                        "name": p["name"],
                        "image": p["image"],
                        "unit": p["unit"],
                        "unit_price": to_decimal128(unit_price),
                        "quantity": qty,
                        "line_total": to_decimal128(line_total),
                    }
                )
            delivery = Decimal("0.00") if subtotal >= Decimal("499.00") else Decimal("40.00")
            total = subtotal + delivery
            created_dt = now - timedelta(days=spec["days_ago"])
            db.orders.insert_one(
                {
                    "order_number": spec["order_number"],
                    "customer_id": customer_id,
                    "items": order_items,
                    "subtotal": to_decimal128(subtotal),
                    "delivery_charge": to_decimal128(delivery),
                    "discount": to_decimal128("0.00"),
                    "promo_code": "",
                    "total_amount": to_decimal128(total),
                    "payment_method": spec["payment_method"],
                    "payment_status": spec["payment_status"],
                    "order_status": spec["status"],
                    "delivery_address": {
                        "full_name": "Priya Sharma",
                        "phone": "9812345678",
                        "email": "priya@freshveg.local",
                        "address": "42 Green Park Avenue, Indiranagar",
                        "city": "Bengaluru",
                        "state": "Karnataka",
                        "pincode": "560038",
                    },
                    "created_at": created_dt,
                    "updated_at": created_dt,
                }
            )

    # 5. Seed default FRESH10 coupon if coupons collection is empty
    if db.coupons.count_documents({}) == 0:
        db.coupons.insert_one(
            {
                "code": "FRESH10",
                "description": "10% off up to ₹100 on fresh vegetables",
                "discount_type": "percentage",
                "discount_value": to_decimal128("10.00"),
                "max_discount": to_decimal128("100.00"),
                "min_order_amount": to_decimal128("0.00"),
                "usage_limit": None,
                "used_count": 0,
                "expires_at": now + timedelta(days=365),
                "is_active": True,
                "created_at": now,
                "updated_at": now,
            }
        )

    return {
        "categories": db.categories.count_documents({}),
        "products": db.products.count_documents({}),
        "users": db.users.count_documents({}),
        "orders": db.orders.count_documents({}),
        "coupons": db.coupons.count_documents({}),
    }
