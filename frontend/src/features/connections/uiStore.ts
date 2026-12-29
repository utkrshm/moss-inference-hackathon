import { create } from "zustand";
import type { ServiceName } from "./services";

interface UiState {
  selectedService: ServiceName;
  selectService: (service: ServiceName) => void;
}

export const useUiStore = create<UiState>()((set) => ({
  selectedService: "supervisor",
  selectService: (selectedService) => set({ selectedService }),
}));
