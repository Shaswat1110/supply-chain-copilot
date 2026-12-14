create or replace table orders as
select
    order_id,
    customer_id,
    order_status,
    cast(order_purchase_timestamp as timestamp) as purchased_at,
    cast(order_delivered_customer_date as timestamp) as delivered_at,
    cast(order_estimated_delivery_date as date) as estimated_date,
    -- The estimate is a day, so compare days. Null when there is nothing to compare.
    cast(order_delivered_customer_date as date)
        > cast(order_estimated_delivery_date as date) as is_late
from raw.orders;

create or replace table order_items as
select
    order_id,
    cast(order_item_id as integer) as order_item_id,
    product_id,
    seller_id,
    cast(price as decimal(12, 2)) as price,
    cast(freight_value as decimal(12, 2)) as freight_value
from raw.order_items;

create or replace table customers as
select customer_id, customer_unique_id, customer_city as city, customer_state as state
from raw.customers;

create or replace table sellers as
select seller_id, seller_city as city, seller_state as state
from raw.sellers;

create or replace table products as
select
    p.product_id,
    coalesce(c.product_category_name_english, p.product_category_name, 'unknown') as category
from raw.products p
left join raw.categories c using (product_category_name);

-- An order can have several reviews: keep the most recent one.
create or replace table reviews as
select order_id, cast(review_score as integer) as score
from raw.reviews
qualify row_number() over (
    partition by order_id
    order by cast(review_answer_timestamp as timestamp) desc, review_id
) = 1;

create or replace table payments as
select order_id, payment_type, cast(payment_value as decimal(12, 2)) as value
from raw.payments;
