import AnimalScannerScreen from "@/components/AnimalScannerScreen";
import { useRouter } from "expo-router";

export default function ScannerRoute() {
  const router = useRouter();

  return (
    <AnimalScannerScreen
      onBack={() => router.back()}
      onOpenZooDex={() => router.replace("/zoodex")}
    />
  );
}
