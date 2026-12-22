-- The refund field stores ledger credit too. The provider payment stays in
-- pay_amount at currency precision. Change all three columns in a single rewrite.
ALTER TABLE payment_orders
    ALTER COLUMN amount TYPE DECIMAL(20,8),
    ALTER COLUMN bonus_amount TYPE DECIMAL(20,8),
    ALTER COLUMN refund_amount TYPE DECIMAL(20,8);
