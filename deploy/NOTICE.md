# Data notice

`olist.duckdb` is a cleaned, adapted copy of the
[Brazilian E-Commerce Public Dataset by Olist](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce)
(Olist and André Sionek), licensed
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).

Changes: text columns were converted to typed columns, product category names were translated to English, only the
latest review per order was kept, and the geolocation table was dropped. Rebuild it with `scripts/export_slim_db.py`.

This copy is shared under the same licence: attribution, non-commercial use only, share alike.
