import { supabase } from "@/lib/supabase";

export async function discoverSpeciesFromQR(qrData: string) {
  // Accept only QR codes using the NatLens format.
  const qrPattern =
    /^natlens:\/\/species\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

  const match = qrData.trim().match(qrPattern);

  if (!match) {
    throw new Error(
      "Invalid QR code. Please scan a valid NatLens animal QR code.",
    );
  }

  const speciesId = match[1];

  // Get the currently logged-in user.
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    throw new Error("Please log in before discovering animals.");
  }

  // Check whether the species exists and is published.
  const { data: species, error: speciesError } = await supabase
    .from("species")
    .select("id, common_name, scientific_name, description, cover_image_url")
    .eq("id", speciesId)
    .eq("is_published", true)
    .maybeSingle();

  if (speciesError) {
    throw speciesError;
  }

  if (!species) {
    throw new Error("Animal not found or is not currently available.");
  }

  // Add the species to the user's collection.
  const { error: insertError } = await supabase
    .from("user_species_collection")
    .insert({
      user_id: user.id,
      species_id: species.id,
    });

  // Handle an animal that has already been discovered.
  // Retry cosmetic unlocks in case a previous attempt failed.
  if (insertError?.code === "23505") {
    const { data: unlockedCosmetics, error: cosmeticError } =
      await supabase.rpc("grant_species_cosmetics", {
        p_species_id: species.id,
      });

    return {
      status: "already_discovered" as const,
      species,
      unlockedCosmetics: unlockedCosmetics ?? [],
      cosmeticError: cosmeticError?.message ?? null,
    };
  }

  if (insertError) {
    throw insertError;
  }

  // Grant cosmetics associated with the newly discovered animal.
  const { data: unlockedCosmetics, error: cosmeticError } = await supabase.rpc(
    "grant_species_cosmetics",
    {
      p_species_id: species.id,
    },
  );

  // A new discovery was recorded.
  // Now update progress for all currently active missions.
  const missionUpdates = [];
  const missionUpdateErrors = [];

  const now = new Date().toISOString();

  const { data: missions, error: missionsError } = await supabase
    .from("missions")
    .select("id")
    .eq("is_active", true)
    .or(`start_at.is.null,start_at.lte.${now}`)
    .or(`end_at.is.null,end_at.gte.${now}`);

  if (missionsError) {
    missionUpdateErrors.push(
      `Unable to retrieve active missions: ${missionsError.message}`,
    );
  } else {
    // Process missions one at a time.
    for (const mission of missions ?? []) {
      const { data, error } = await supabase.rpc("complete_mission", {
        p_mission_id: mission.id,
      });

      if (error) {
        missionUpdateErrors.push(`Mission ${mission.id}: ${error.message}`);
        continue;
      }

      if (data?.[0]) {
        missionUpdates.push(data[0]);
      }
    }
  }

  return {
    status: "discovered" as const,
    species,
    missionUpdates,
    missionUpdateErrors,
    unlockedCosmetics: unlockedCosmetics ?? [],
    cosmeticError: cosmeticError?.message ?? null,
  };
}
