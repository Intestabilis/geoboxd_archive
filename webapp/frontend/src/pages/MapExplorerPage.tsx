import React, { useState } from "react";
import { MapComponent, type PoiProperties } from "../components/MapComponent";
import { PoiSidebar } from "../components/PoiSidebar";

export const MapExplorerPage = () => {
  const [selectedPoi, setSelectedPoi] = useState<PoiProperties | null>(null);

  return (
    // flex (горизонтально) гарантує, що сайдбар буде СПРАВА, а не зверху
    <div className="flex w-screen h-screen overflow-hidden bg-slate-50">
      {/* Мапа заповнює залишок екрану */}
      <div className="flex-1 relative h-full w-full">
        <MapComponent onPoiSelect={setSelectedPoi} />
      </div>

      {/* Сайдбар з Letterboxd-стилями. З'являється плавно */}
      <div
        className={`h-full bg-white shadow-2xl transition-all duration-300 z-20 ${
          selectedPoi
            ? "w-[400px] border-l border-slate-200"
            : "w-0 overflow-hidden"
        }`}
      >
        <div className="w-[400px] h-full">
          <PoiSidebar poi={selectedPoi} onClose={() => setSelectedPoi(null)} />
        </div>
      </div>
    </div>
  );
};
