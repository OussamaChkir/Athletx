import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { AppText } from "@/components/kit";
import { isLoadable, recentOneRepMax, roundToPlates, weightForReps } from "@/lib/one-rep-max";
import { colors, radius, spacing } from "@/lib/theme";
import { useWeightUnit } from "@/lib/units";
import { fromKg, roundWeight } from "@/lib/weight";
import { useWorkoutStore } from "@/store/workout-store";

const REP_TARGETS = [5, 8, 10, 12];

/** Estimated one-rep max on the exercise screen, with the matching load for common rep targets. */
export function OneRepMaxCard({ exercise }: { exercise: { _id: string; title: string; equipment: string[] } }) {
  const { t } = useTranslation("exercises");
  const history = useWorkoutStore((s) => s.history);
  const unit = useWeightUnit();
  if (!isLoadable(exercise)) return null;
  const oneRepMaxKg = recentOneRepMax(history, exercise._id);

  return (
    <View style={styles.card}>
      <AppText variant="titleSmall">{t("oneRepMax.title")}</AppText>
      {oneRepMaxKg == null ? (
        <AppText variant="bodyMedium" color="textSecondary">
          {t("oneRepMax.empty")}
        </AppText>
      ) : (
        <>
          <AppText variant="titleLarge" color="accent">
            {roundWeight(fromKg(oneRepMaxKg, unit), 1)} {unit}
          </AppText>
          <View style={styles.row}>
            {REP_TARGETS.map((reps) => (
              <View key={reps} style={styles.cell}>
                <AppText variant="labelLarge">{roundToPlates(fromKg(weightForReps(oneRepMaxKg, reps), unit), unit)}</AppText>
                <AppText variant="caption" color="textSecondary">
                  {t("oneRepMax.reps", { n: reps })}
                </AppText>
              </View>
            ))}
          </View>
          <AppText variant="bodyMedium" color="textSecondary">
            {t("oneRepMax.note")}
          </AppText>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.bgSurface, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm },
  row: { flexDirection: "row", gap: spacing.sm },
  cell: { flex: 1, alignItems: "center", backgroundColor: colors.bgInset, borderRadius: radius.sm, paddingVertical: spacing.sm },
});
