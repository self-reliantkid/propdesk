export const metadata = { title: "Offline" };
export const dynamic = "force-static";

export default function Offline() {
  return (
    <div className="grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <h1 className="text-2xl font-bold">You are offline</h1>
        <p className="text-muted-foreground mt-2">PropertyDesk needs an internet connection. Please check your connection and try again.</p>
      </div>
    </div>
  );
}
