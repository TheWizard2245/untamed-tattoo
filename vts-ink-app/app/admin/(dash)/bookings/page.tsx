import BookingsBoard, { type BookingRow } from "@/components/admin/BookingsBoard";
import { bookingsStorageReady, listBookings } from "@/lib/bookings-store";
import { site } from "@/lib/config";
import { gcalConfigured } from "@/lib/gcal";

export default async function BookingsPage() {
  const bookings = await listBookings();
  const rows: BookingRow[] = bookings.map((b) => ({
    id: b.id,
    name: `${b.answers.firstName} ${b.answers.lastName}`.trim() || "Client",
    phone: b.answers.phone,
    email: b.answers.email,
    status: b.status,
    source: b.source,
    createdAt: b.createdAt,
    appointment: b.appointment,
    picks: b.answers.picks,
    timeOfDay: b.answers.timeOfDay,
    summary: [b.answers.placement, b.answers.size].filter(Boolean).join(" · "),
    depositPaid: b.deposit.paid,
    gcalError: b.gcalError,
  }));
  return (
    <BookingsBoard
      rows={rows}
      google={gcalConfigured()}
      storageReady={bookingsStorageReady()}
      defaults={{ start: site.defaultStartTime, mins: site.defaultSessionMins }}
    />
  );
}
