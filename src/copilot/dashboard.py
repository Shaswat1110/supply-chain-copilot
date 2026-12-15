"""Fixed queries behind the dashboard. They use the meanings in metrics.toml."""

from pathlib import Path

from copilot.db import run_select

COUNTED = "o.order_status not in ('canceled', 'unavailable')"

KPIS = f"""
select
    (select count(*) from orders) as orders,
    (select sum(i.price) from order_items i join orders o using (order_id) where {COUNTED}) as revenue,
    (select avg(is_late::int) from orders) as late_delivery_rate,
    (select avg(date_diff('day', purchased_at, delivered_at)) from orders) as delivery_days,
    (select avg(score) from reviews) as review_score,
    (select min(purchased_at)::date from orders) as first_order,
    (select max(purchased_at)::date from orders) as last_order
"""

SERIES = {
    "monthly_revenue": f"""
        select strftime(date_trunc('month', o.purchased_at), '%Y-%m') as month, sum(i.price) as revenue
        from order_items i join orders o using (order_id)
        where {COUNTED} group by 1
        -- The dataset starts and ends with almost empty months, which would draw a false cliff.
        having count(distinct o.order_id) >= 50
        order by 1""",
    "late_by_state": """
        select c.state, avg(o.is_late::int) as late_rate
        from orders o join customers c using (customer_id)
        group by 1 having count(o.is_late) >= 5 order by late_rate desc limit 10""",
    "top_categories": f"""
        select p.category, sum(i.price) as revenue
        from order_items i join orders o using (order_id) join products p using (product_id)
        where {COUNTED} group by 1 order by revenue desc limit 8""",
    "review_scores": """
        select cast(score as varchar) as score, count(*) as reviews
        from reviews group by 1 order by 1""",
}


def build(db_path: Path) -> dict:
    columns, rows, _ = run_select(db_path, KPIS)
    result = {"kpis": dict(zip(columns, rows[0]))}
    for name, sql in SERIES.items():
        columns, rows, _ = run_select(db_path, sql)
        result[name] = [dict(zip(columns, row)) for row in rows]
    return result
