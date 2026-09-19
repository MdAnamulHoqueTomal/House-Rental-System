import { useState, type ReactNode } from "react";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, afterEach } from "vitest";

import { AddressMapPicker } from "../../src/views/components/properties/AddressMapPicker";
import * as geocodingApi from "../../src/models/api/geocoding.api";

vi.mock("../../src/models/api/geocoding.api", () => ({
  searchAddress: vi.fn(),
}));

// Mock react-leaflet
vi.mock("react-leaflet", () => {
  return {
    MapContainer: ({ children }: { children: ReactNode }) => <div data-testid="map-container">{children}</div>,
    TileLayer: () => <div data-testid="tile-layer" />,
    Marker: () => <div data-testid="marker" />,
    useMap: () => ({
      setView: vi.fn(),
      getZoom: vi.fn(() => 16),
    }),
    useMapEvents: () => ({}),
  };
});

describe("AddressMapPicker", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("should render and display initial coordinates", () => {
    render(
      <AddressMapPicker
        address="123 Test St"
        latitude={23.0}
        longitude={90.0}
        isConfirmed
        onChange={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    expect(screen.getByPlaceholderText(/Type an address in Bangladesh/)).toBeInTheDocument();
    expect(screen.getByTestId("map-container")).toBeInTheDocument();
  });

  it("should call searchAddress and display candidates on input", async () => {
    vi.mocked(geocodingApi.searchAddress).mockResolvedValueOnce([
      { displayName: "Candidate 1", latitude: 23.1, longitude: 90.1 },
      { displayName: "Candidate 2", latitude: 23.2, longitude: 90.2 },
    ]);

    render(<AddressMapPickerHarness />);

    await userEvent.type(screen.getByPlaceholderText(/Type an address in Bangladesh/), "Candidate");

    await waitFor(
      () => {
        expect(geocodingApi.searchAddress).toHaveBeenCalledWith("Candidate", expect.any(AbortSignal));
      },
      { timeout: 1500 },
    ); // Wait for 1s debounce

    expect(await screen.findByText("Candidate 1")).toBeInTheDocument();
    expect(await screen.findByText("Candidate 2")).toBeInTheDocument();
  });

  it("requires explicit confirmation after selecting a candidate", async () => {
    const onChange = vi.fn();
    const onConfirm = vi.fn();
    vi.mocked(geocodingApi.searchAddress).mockResolvedValueOnce([
      { displayName: "Dhanmondi, Dhaka", latitude: 23.7465, longitude: 90.376 },
    ]);
    render(<AddressMapPickerHarness initialAddress="Dhanmondi" onChangeSpy={onChange} onConfirmSpy={onConfirm} />);

    await userEvent.click(await screen.findByRole("button", { name: "Dhanmondi, Dhaka" }, { timeout: 1500 }));
    expect(onChange).toHaveBeenCalledWith({
      address: "Dhanmondi, Dhaka",
      latitude: 23.7465,
      longitude: 90.376,
    });

    await userEvent.click(screen.getByRole("button", { name: "Confirm address and pin" }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});

function AddressMapPickerHarness({
  initialAddress = "",
  onChangeSpy = () => undefined,
  onConfirmSpy = () => undefined,
}: {
  initialAddress?: string;
  onChangeSpy?: (value: { address: string; latitude: number | string; longitude: number | string }) => void;
  onConfirmSpy?: () => void;
}) {
  const [location, setLocation] = useState({ address: initialAddress, latitude: "", longitude: "" });
  const [confirmed, setConfirmed] = useState(false);
  return (
    <AddressMapPicker
      {...location}
      isConfirmed={confirmed}
      onChange={(value) => {
        onChangeSpy(value);
        setConfirmed(false);
        setLocation({
          address: value.address,
          latitude: String(value.latitude),
          longitude: String(value.longitude),
        });
      }}
      onConfirm={() => {
        onConfirmSpy();
        setConfirmed(true);
      }}
    />
  );
}
