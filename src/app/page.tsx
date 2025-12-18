import GuestDashboard from "@/components/GuestDashboard";

export default function Home() {
  return (
    <main className="min-h-screen bg-neutral-100/60 pb-16">
      <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 lg:px-8">
        <GuestDashboard />
      </div>
    </main>
  );
}
