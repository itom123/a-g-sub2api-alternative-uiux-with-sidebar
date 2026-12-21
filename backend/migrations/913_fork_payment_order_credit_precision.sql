-- Balance recharges convert the paid CNY amount to the USD ledger. users.balance
-- and redeem_codes.value already keep 8 decimals, but the order kept only cents,
-- and fulfillment credits the stored order amount: CNY 100 became USD 14.92 and
-- displayed back as CNY 100.02. Widen only the USD credit columns; pay_amount
-- (the money actually paid) and refund_amount keep their currency precision.
-- Widening the scale preserves every existing value exactly.
ALTER TABLE payment_orders ALTER COLUMN amount TYPE DECIMAL(20,8);
ALTER TABLE payment_orders ALTER COLUMN bonus_amount TYPE DECIMAL(20,8);
