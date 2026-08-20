import { Suspense } from "react";
import { PinForm } from "./pin-form";

export default function PinPage() {
  return (
    <>
      <header className="topbar">
        <div className="brand">Joy Phone Antrian</div>
      </header>

      <main className="container">
        <section className="card panel pin-panel">
          <h1>Masukkan PIN</h1>
          <Suspense fallback={<p className="hint">Memuat PIN...</p>}>
            <PinForm />
          </Suspense>
        </section>
      </main>
    </>
  );
}
