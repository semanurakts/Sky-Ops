import type { Prisma } from "../generated/prisma/client.js";

interface FlightArrivalPersonnel {
  id: string;
  fatiguePoint: number | null;
  dailyFlightHours: number | null;
}

interface FlightArrivalOperationsInput {
  destinationAirportId: string;
  destinationAirportCode: string;
  departureTime: string;
  routeDurationMinutes: number;
  personnel: FlightArrivalPersonnel[];
  aircraftId: string | null;
  arrivalTime: Date;
}

export async function applyFlightArrivalOperations(
  tx: Prisma.TransactionClient,
  input: FlightArrivalOperationsInput,
): Promise<void> {
  const durationHours = input.routeDurationMinutes / 60;

  const departureHour = Number.parseInt(
    input.departureTime.slice(0, 2),
    10,
  );

  const nightMultiplier =
    departureHour >= 0 && departureHour < 6 ? 1.5 : 1;

  const fatigueIncrease = Math.round(
    (durationHours <= 2.5 ? 15 : 20) * nightMultiplier,
  );

  for (const person of input.personnel) {
    const currentFatigue = Math.trunc(person.fatiguePoint ?? 0);

    const newFatigue = Math.min(
      currentFatigue + fatigueIncrease,
      100,
    );

    await tx.personnel.update({
      where: { id: person.id },
      data: {
        currentAirportId: input.destinationAirportId,
        currentLocation: input.destinationAirportCode,
        dailyFlightHours: Number(
          (
            (person.dailyFlightHours ?? 0) + durationHours
          ).toFixed(1),
        ),
        fatiguePoint: newFatigue,
        status: newFatigue >= 80 ? "Yorgun" : "Müsait",
        risk:
          newFatigue >= 80
            ? "Yüksek"
            : newFatigue >= 50
              ? "Orta"
              : "Düşük",
        lastDecayTime: input.arrivalTime,
      },
    });
  }

  if (input.aircraftId) {
    await tx.aircraft.update({
      where: { id: input.aircraftId },
      data: {
        currentAirportId: input.destinationAirportId,
      },
    });
  }
}