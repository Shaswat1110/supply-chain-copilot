"""Write small MADE-UP CSVs in the Olist layout, to try the app without the real data."""

import csv
import random
from datetime import datetime, timedelta
from pathlib import Path

from copilot.pipeline import RAW_FILES


def write(folder: Path, table: str, rows: list[dict]) -> None:
    with open(folder / RAW_FILES[table], "w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)


def make(folder: Path, n_orders: int = 500, seed: int = 7) -> None:
    random.seed(seed)
    folder.mkdir(parents=True, exist_ok=True)
    states = ["SP", "RJ", "MG", "BA"]
    categories = {"brinquedos": "toys", "livros": "books", "moveis": "furniture"}
    sellers = [{"seller_id": f"s{i}", "seller_city": "city", "seller_state": random.choice(states)}
               for i in range(20)]
    products = [{"product_id": f"p{i}", "product_category_name": random.choice(list(categories))}
                for i in range(60)]
    orders, items, customers, reviews, payments = [], [], [], [], []
    for i in range(n_orders):
        order_id, customer_id = f"o{i}", f"c{i}"
        bought = datetime(2018, 1, 1) + timedelta(days=random.randrange(240), hours=10)
        status = random.choices(["delivered", "shipped", "canceled"], [90, 6, 4])[0]
        arrived = bought + timedelta(days=random.randint(2, 25))
        orders.append({
            "order_id": order_id, "customer_id": customer_id, "order_status": status,
            "order_purchase_timestamp": bought,
            "order_delivered_customer_date": arrived if status == "delivered" else "",
            "order_estimated_delivery_date": bought.date() + timedelta(days=18),
        })
        customers.append({"customer_id": customer_id, "customer_unique_id": f"u{i % 400}",
                          "customer_city": "city", "customer_state": random.choice(states)})
        price = round(random.uniform(10, 300), 2)
        items.append({"order_id": order_id, "order_item_id": 1,
                      "product_id": random.choice(products)["product_id"],
                      "seller_id": random.choice(sellers)["seller_id"],
                      "price": price, "freight_value": 12.5})
        reviews.append({"review_id": f"r{i}", "order_id": order_id,
                        "review_score": random.randint(1, 5),
                        "review_answer_timestamp": arrived})
        payments.append({"order_id": order_id, "payment_type": random.choice(["card", "boleto"]),
                         "payment_value": round(price + 12.5, 2)})
    names = [{"product_category_name": k, "product_category_name_english": v}
             for k, v in categories.items()]
    for table, rows in [("orders", orders), ("order_items", items), ("customers", customers),
                        ("sellers", sellers), ("products", products), ("reviews", reviews),
                        ("payments", payments), ("categories", names)]:
        write(folder, table, rows)


if __name__ == "__main__":
    make(Path("data/sample"))
    print("Made-up sample data written to data/sample")
