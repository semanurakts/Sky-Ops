-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "BookingPassengerType" AS ENUM ('ADULT', 'CHILD', 'INFANT');

-- CreateEnum
CREATE TYPE "CabinClass" AS ENUM ('ECONOMY', 'BUSINESS', 'FIRST');

-- CreateEnum
CREATE TYPE "BookingLegType" AS ENUM ('OUTBOUND', 'RETURN');

-- CreateEnum
CREATE TYPE "BookingSeatStatus" AS ENUM ('HELD', 'CONFIRMED', 'RELEASED');

-- CreateTable
CREATE TABLE "Aircraft" (
    "id" UUID NOT NULL,
    "registration" VARCHAR(20) NOT NULL,
    "manufacturer" VARCHAR(80) NOT NULL,
    "model" VARCHAR(80) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Aircraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AircraftSeat" (
    "id" UUID NOT NULL,
    "aircraftId" UUID NOT NULL,
    "seatNumber" VARCHAR(5) NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "columnLetter" VARCHAR(2) NOT NULL,
    "cabinClass" "CabinClass" NOT NULL,
    "isExitRow" BOOLEAN NOT NULL DEFAULT false,
    "isExtraLegroom" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "AircraftSeat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FlightAircraft" (
    "flightId" VARCHAR(20) NOT NULL,
    "aircraftId" UUID NOT NULL,
    "assignedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FlightAircraft_pkey" PRIMARY KEY ("flightId")
);

-- CreateTable
CREATE TABLE "FlightSeat" (
    "id" UUID NOT NULL,
    "flightId" VARCHAR(20) NOT NULL,
    "aircraftSeatId" UUID NOT NULL,

    CONSTRAINT "FlightSeat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FlightFare" (
    "id" UUID NOT NULL,
    "flightId" VARCHAR(20) NOT NULL,
    "cabinClass" "CabinClass" NOT NULL,
    "adultPrice" DECIMAL(10,2) NOT NULL,
    "childPrice" DECIMAL(10,2) NOT NULL,
    "infantPrice" DECIMAL(10,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'TRY',

    CONSTRAINT "FlightFare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" UUID NOT NULL,
    "bookingReference" VARCHAR(20) NOT NULL,
    "userId" UUID NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING',
    "contactEmail" VARCHAR(254) NOT NULL,
    "contactPhone" VARCHAR(30),
    "currency" VARCHAR(3) NOT NULL DEFAULT 'TRY',
    "totalAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMPTZ(3),
    "confirmedAt" TIMESTAMPTZ(3),
    "cancelledAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingPassenger" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "type" "BookingPassengerType" NOT NULL,
    "firstName" VARCHAR(80) NOT NULL,
    "lastName" VARCHAR(80) NOT NULL,
    "dateOfBirth" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingPassenger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingFlight" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "flightId" VARCHAR(20) NOT NULL,
    "legType" "BookingLegType" NOT NULL,
    "cabinClass" "CabinClass" NOT NULL,
    "fareAmount" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "BookingFlight_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingSeat" (
    "id" UUID NOT NULL,
    "bookingFlightId" UUID NOT NULL,
    "bookingPassengerId" UUID NOT NULL,
    "flightSeatId" UUID NOT NULL,
    "status" "BookingSeatStatus" NOT NULL DEFAULT 'HELD',
    "holdExpiresAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingSeat_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Aircraft_registration_key" ON "Aircraft"("registration");

-- CreateIndex
CREATE INDEX "AircraftSeat_aircraftId_cabinClass_idx" ON "AircraftSeat"("aircraftId", "cabinClass");

-- CreateIndex
CREATE UNIQUE INDEX "AircraftSeat_aircraftId_seatNumber_key" ON "AircraftSeat"("aircraftId", "seatNumber");

-- CreateIndex
CREATE INDEX "FlightAircraft_aircraftId_idx" ON "FlightAircraft"("aircraftId");

-- CreateIndex
CREATE INDEX "FlightSeat_flightId_idx" ON "FlightSeat"("flightId");

-- CreateIndex
CREATE UNIQUE INDEX "FlightSeat_flightId_aircraftSeatId_key" ON "FlightSeat"("flightId", "aircraftSeatId");

-- CreateIndex
CREATE INDEX "FlightFare_flightId_idx" ON "FlightFare"("flightId");

-- CreateIndex
CREATE UNIQUE INDEX "FlightFare_flightId_cabinClass_key" ON "FlightFare"("flightId", "cabinClass");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_bookingReference_key" ON "Booking"("bookingReference");

-- CreateIndex
CREATE INDEX "Booking_userId_status_idx" ON "Booking"("userId", "status");

-- CreateIndex
CREATE INDEX "Booking_status_expiresAt_idx" ON "Booking"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "BookingPassenger_bookingId_idx" ON "BookingPassenger"("bookingId");

-- CreateIndex
CREATE INDEX "BookingFlight_flightId_idx" ON "BookingFlight"("flightId");

-- CreateIndex
CREATE UNIQUE INDEX "BookingFlight_bookingId_legType_key" ON "BookingFlight"("bookingId", "legType");

-- CreateIndex
CREATE INDEX "BookingSeat_flightSeatId_idx" ON "BookingSeat"("flightSeatId");

-- CreateIndex
CREATE INDEX "BookingSeat_bookingFlightId_bookingPassengerId_idx" ON "BookingSeat"("bookingFlightId", "bookingPassengerId");

-- CreateIndex
CREATE INDEX "BookingSeat_status_holdExpiresAt_idx" ON "BookingSeat"("status", "holdExpiresAt");

-- AddForeignKey
ALTER TABLE "AircraftSeat" ADD CONSTRAINT "AircraftSeat_aircraftId_fkey" FOREIGN KEY ("aircraftId") REFERENCES "Aircraft"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FlightAircraft" ADD CONSTRAINT "FlightAircraft_flightId_fkey" FOREIGN KEY ("flightId") REFERENCES "Flight"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FlightAircraft" ADD CONSTRAINT "FlightAircraft_aircraftId_fkey" FOREIGN KEY ("aircraftId") REFERENCES "Aircraft"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FlightSeat" ADD CONSTRAINT "FlightSeat_flightId_fkey" FOREIGN KEY ("flightId") REFERENCES "Flight"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FlightSeat" ADD CONSTRAINT "FlightSeat_aircraftSeatId_fkey" FOREIGN KEY ("aircraftSeatId") REFERENCES "AircraftSeat"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FlightFare" ADD CONSTRAINT "FlightFare_flightId_fkey" FOREIGN KEY ("flightId") REFERENCES "Flight"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingPassenger" ADD CONSTRAINT "BookingPassenger_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingFlight" ADD CONSTRAINT "BookingFlight_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingFlight" ADD CONSTRAINT "BookingFlight_flightId_fkey" FOREIGN KEY ("flightId") REFERENCES "Flight"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingSeat" ADD CONSTRAINT "BookingSeat_bookingFlightId_fkey" FOREIGN KEY ("bookingFlightId") REFERENCES "BookingFlight"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingSeat" ADD CONSTRAINT "BookingSeat_bookingPassengerId_fkey" FOREIGN KEY ("bookingPassengerId") REFERENCES "BookingPassenger"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingSeat" ADD CONSTRAINT "BookingSeat_flightSeatId_fkey" FOREIGN KEY ("flightSeatId") REFERENCES "FlightSeat"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Prevent the same seat from being actively held or confirmed twice.
CREATE UNIQUE INDEX "BookingSeat_flightSeatId_active_key"
ON "BookingSeat" ("flightSeatId")
WHERE "status" IN ('HELD', 'CONFIRMED');

-- Prevent a passenger from holding multiple active seats on the same booking leg.
CREATE UNIQUE INDEX "BookingSeat_bookingFlightId_bookingPassengerId_active_key"
ON "BookingSeat" ("bookingFlightId", "bookingPassengerId")
WHERE "status" IN ('HELD', 'CONFIRMED');
