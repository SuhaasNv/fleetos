-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "operator" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'INVITED',
    "contact_email" TEXT NOT NULL,
    "contact_phone" TEXT,
    "turnaround_buffer_minutes" INTEGER NOT NULL DEFAULT 120,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "operator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "location" (
    "id" UUID NOT NULL,
    "operator_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "timezone" TEXT NOT NULL,
    "opening_hours" JSONB NOT NULL,
    "contact_phone" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "location_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "category" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "display_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle" (
    "id" UUID NOT NULL,
    "operator_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "registration_number" TEXT NOT NULL,
    "make" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "transmission" TEXT,
    "fuel_type" TEXT,
    "seats" INTEGER,
    "doors" INTEGER,
    "luggage" INTEGER,
    "description" TEXT,
    "daily_rate_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'SGD',
    "operational_status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "listed" BOOLEAN NOT NULL DEFAULT false,
    "retired_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_photo" (
    "id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "storage_key" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "is_cover" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_photo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_window" (
    "id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "type" TEXT NOT NULL,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "booking_block_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_window_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_record" (
    "id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "service" TEXT NOT NULL,
    "actor_id" UUID,
    "actor_type" TEXT NOT NULL,
    "admin_group" TEXT,
    "action" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_id" UUID,
    "reason" TEXT,
    "changes" JSONB,
    "ip_prefix" TEXT,
    "correlation_id" UUID,
    "retention_class" TEXT NOT NULL DEFAULT 'DEFAULT_1Y',

    CONSTRAINT "audit_record_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "location_operator_id_idx" ON "location"("operator_id");

-- CreateIndex
CREATE UNIQUE INDEX "category_name_key" ON "category"("name");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_registration_number_key" ON "vehicle"("registration_number");

-- CreateIndex
CREATE INDEX "vehicle_operator_id_location_id_idx" ON "vehicle"("operator_id", "location_id");

-- CreateIndex
CREATE INDEX "vehicle_category_id_idx" ON "vehicle"("category_id");

-- CreateIndex
CREATE INDEX "vehicle_photo_vehicle_id_idx" ON "vehicle_photo"("vehicle_id");

-- CreateIndex
CREATE INDEX "maintenance_window_vehicle_id_starts_at_idx" ON "maintenance_window"("vehicle_id", "starts_at");

-- CreateIndex
CREATE INDEX "audit_record_occurred_at_idx" ON "audit_record"("occurred_at");

-- AddForeignKey
ALTER TABLE "location" ADD CONSTRAINT "location_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "operator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "operator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_photo" ADD CONSTRAINT "vehicle_photo_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_window" ADD CONSTRAINT "maintenance_window_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Constraints the application also checks (defence in depth, ERD "Key constraints").
ALTER TABLE "operator" ADD CONSTRAINT "operator_status_check" CHECK ("status" IN ('INVITED', 'ACTIVE', 'SUSPENDED'));
ALTER TABLE "operator" ADD CONSTRAINT "operator_turnaround_check" CHECK ("turnaround_buffer_minutes" BETWEEN 0 AND 1440);
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_rate_check" CHECK ("daily_rate_minor" > 0);
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_status_check" CHECK ("operational_status" IN ('ACTIVE', 'IN_MAINTENANCE', 'RETIRED'));
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_retired_unlisted_check" CHECK (NOT ("listed" AND "operational_status" = 'RETIRED'));
-- RULE-31: a listed vehicle has every required field (the cover photo is checked in the application).
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_listed_complete_check" CHECK (
  NOT "listed" OR (
    "transmission" IS NOT NULL AND "fuel_type" IS NOT NULL AND "seats" IS NOT NULL
    AND "doors" IS NOT NULL AND "luggage" IS NOT NULL AND "description" IS NOT NULL
  )
);
ALTER TABLE "maintenance_window" ADD CONSTRAINT "maintenance_window_range_check" CHECK ("ends_at" > "starts_at");
ALTER TABLE "maintenance_window" ADD CONSTRAINT "maintenance_window_status_check" CHECK ("status" IN ('SCHEDULED', 'COMPLETED', 'CANCELLED'));
-- One cover photo per vehicle.
CREATE UNIQUE INDEX "vehicle_photo_one_cover" ON "vehicle_photo"("vehicle_id") WHERE "is_cover";

-- Seeded categories (FR-FLT-007); platform admins manage them afterwards. Fixed UUID v7 style IDs.
INSERT INTO "category" ("id", "name", "description", "display_order") VALUES
  ('01940000-0000-7000-8000-000000000001', 'Economy', 'Small, low-cost cars', 1),
  ('01940000-0000-7000-8000-000000000002', 'Compact', 'Compact hatchbacks', 2),
  ('01940000-0000-7000-8000-000000000003', 'Sedan', 'Four-door saloons', 3),
  ('01940000-0000-7000-8000-000000000004', 'SUV', 'Sport utility vehicles', 4),
  ('01940000-0000-7000-8000-000000000005', 'MPV', 'Multi-purpose family vehicles', 5),
  ('01940000-0000-7000-8000-000000000006', 'Premium', 'Premium and luxury cars', 6),
  ('01940000-0000-7000-8000-000000000007', 'Van', 'Vans and large passenger carriers', 7);

-- audit_record is insert-only (NFR-SEC-011). The service owns its tables, so a grant cannot
-- enforce this; a trigger does.
CREATE FUNCTION audit_record_insert_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_record is insert-only';
END;
$$;

CREATE TRIGGER audit_record_no_change
  BEFORE UPDATE OR DELETE ON "audit_record"
  FOR EACH ROW EXECUTE FUNCTION audit_record_insert_only();
