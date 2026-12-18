ALTER TABLE goods_receipts
    ADD COLUMN cancelled_at TIMESTAMPTZ,
    ADD COLUMN cancelled_by BIGINT REFERENCES app_users(id),
    ADD COLUMN cancellation_reason VARCHAR(500),
    ADD CONSTRAINT goods_receipts_cancellation_fields_check CHECK (
        (cancelled_at IS NULL AND cancelled_by IS NULL AND cancellation_reason IS NULL)
        OR (cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL AND cancellation_reason IS NOT NULL)
    );

ALTER TABLE inventory_movements
    DROP CONSTRAINT inventory_movements_movement_type_check;

ALTER TABLE inventory_movements
    ADD CONSTRAINT inventory_movements_movement_type_check CHECK (movement_type IN
        ('OPENING', 'MIGRATION_BASELINE', 'MANUAL_ADJUSTMENT', 'GOODS_RECEIPT', 'GOODS_RECEIPT_REVERSAL'));

COMMENT ON COLUMN goods_receipts.cancelled_at IS
    'Receipt cancellation is recorded in place; receipt rows are retained for auditability.';
