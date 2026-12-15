# Data dictionary

*Written for this demo project.*

## Order status values
An order's status is one of: created, approved, invoiced, processing, shipped, delivered, canceled or unavailable.

## Revenue
Revenue is the sum of item prices. It excludes freight and excludes canceled and unavailable orders.

## Reviews
Each order has at most one review score, from 1 to 5. When an order has several reviews, the most recent one is used.

## Data limits
The data is a historical sample that ends in 2018. For words like "today" or "last month", the latest purchase date in the data is treated as today.
