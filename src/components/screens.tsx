import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  ActivityIndicator,
  Modal,
  StatusBar,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { getExerciseImageSource } from "@/lib/exercise-image";
import { getProgramImage } from "@/lib/program-images";
import DraggableFlatList, { RenderItemParams } from "react-native-draggable-flatlist";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { intlLocale, useLanguage } from "@/i18n";
import { useGlossary } from "@/i18n/glossary";
import { exerciseSearchText, exerciseSteps, exerciseTitle } from "@/lib/exercise-i18n";
import {
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameDay,
  getDay,
  startOfWeek,
  endOfWeek,
} from "date-fns";
import {
  ArrowLeft,
  Calendar,
  CalendarCheck,
  ChevronDown,
  Clock,
  Crown,
  Dumbbell,
  Edit3,
  Flame,
  Info,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Zap,
  X,
  Lock,
} from "lucide-react-native";
import { filterExercises, getExerciseById } from "@/lib/exercises";
import { colors, fonts, radius, spacing, theme } from "@/lib/theme";
import {
  PROGRAMS,
  buildDayExercises,
  dayMinutes,
  getProgram,
  localizedProgram,
  programEquipment,
  programIndex,
  programMinutes,
  type Program,
  type ProgramLevel,
} from "@/lib/programs";
import { AppText, Button, Chip, StatCard } from "@/components/kit";
import { SMART_PLAN_ID, useWorkoutStore, type DayPlan } from "@/store/workout-store";
import { useOnboardingStore } from "@/store/onboarding-store";
import { applyTrainingStyle, estimateMinutes, pairedRest } from "@/lib/training-style";
import { OneRepMaxCard } from "@/components/one-rep-max-card";
import { PremiumPopup } from "@/components/premium-popup";
import type { PaywallReason } from "@/lib/entitlements";
import { usePremiumAccess } from "@/lib/use-premium-access";
import {
  ADS_SUPPORTED,
  REWARDED_UNLOCK_MS,
  preloadRewarded,
  showRewardedForWorkout,
  useRewardedStatus,
} from "@/lib/ads";
/*import { AdBanner } from "@/components/AdBanner"; */


function getWeekDates(): { date: number; dayIndex: number; isToday: boolean }[] {
  const now = new Date();
  const todayDOW = now.getDay();
  const result = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() - todayDOW + i);
    result.push({
      date: d.getDate(),
      dayIndex: i,
      isToday: i === todayDOW,
    });
  }
  return result;
}

/* ===== HOMEPAGE ===== */
const card = {
  backgroundColor: theme.surface,
  borderColor: theme.border,
  borderWidth: 1,
  borderRadius: 16,
} as const;

function Pill({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress(): void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.pill, active && styles.pillActive]}>
      <Text style={[styles.pillText, active && styles.neon]}>{label}</Text>
    </Pressable>
  );
}

export function TrainScreen() {
  const { t } = useTranslation("home");
  const language = useLanguage();
  const s = useWorkoutStore();
  const weekDates = useMemo(() => getWeekDates(), []);
  const [selectedDay, setSelectedDay] = useState(() => new Date().getDay());
  const [planDropdownVisible, setPlanDropdownVisible] = useState(false);
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [paywallReason, setPaywallReason] = useState<PaywallReason | null>(null);
  const [premiumVisible, setPremiumVisible] = useState(false);
  const access = usePremiumAccess();
  const onboarded = useOnboardingStore((o) => o.isCompleted && o.goal !== null);

  // Weekly Streak Calculation
  const history = s.history;
  const today = useMemo(() => new Date(), []);
  const startOfCurrentWeek = startOfWeek(today, { weekStartsOn: 0 });
  const endOfCurrentWeek = endOfWeek(today, { weekStartsOn: 0 });

  const workoutsThisWeek = useMemo(() => {
    return history.filter((h) => {
      const d = new Date(h.completedAt);
      return d >= startOfCurrentWeek && d <= endOfCurrentWeek;
    });
  }, [history, startOfCurrentWeek, endOfCurrentWeek]);

  // Calendar Grid (Current Month)
  const calendarDays = useMemo(() => {
    const monthStart = startOfMonth(today);
    const monthEnd = endOfMonth(monthStart);
    const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });
    const startingDayIndex = getDay(monthStart);
    return Array(startingDayIndex).fill(null).concat(daysInMonth);
  }, [today]);

  const monthTitle = useMemo(() => {
    const title = today.toLocaleDateString(intlLocale(language), { month: "long", year: "numeric" });
    return title.charAt(0).toUpperCase() + title.slice(1);
  }, [today, language]);

  const weekPlan = s.plans.find((p) => p.id === s.activePlanId) ?? null;
  const todayPlan: DayPlan | null = weekPlan?.days[selectedDay] ?? null;
  // Shown in the order they will be performed with the chosen training style.
  const exercises = applyTrainingStyle(todayPlan?.exercises ?? s.currentWorkout, s.trainingStyle, s.focus, getExerciseById);
  const isRest = todayPlan?.isRest ?? false;
  // Rest days are stored with the raw label "Rest"; show it translated.
  const workoutLabel =
    isRest && (!todayPlan?.label || todayPlan.label === "Rest") ? t("restLabel") : (todayPlan?.label ?? t("custom"));

  const estimatedMinutes = estimateMinutes(exercises);
  const estimatedCal = Math.round(estimatedMinutes * 4.5);

  const handleDayPress = (dayIndex: number) => {
    setSelectedDay(dayIndex);
    if (weekPlan) {
      const day = weekPlan.days[dayIndex];
      if (day && !day.isRest) {
        s.loadDayWorkout(dayIndex);
      }
    }
  };

  const handleStartWorkout = () => {
    if (!exercises.length) return;
    // Start what is on screen, not whatever was loaded last (for example on another day).
    if (weekPlan && todayPlan) s.loadDayWorkout(selectedDay);
    s.saveCurrentWorkout();
    s.startLiveSession(s.trainingStyle);
    router.push("/live");
  };

  return (
    <View style={styles.page}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ---- Header ---- */}
        <View style={trainStyles.header}>
          <Pressable
            style={trainStyles.headerTitle}
            onPress={() => setPlanDropdownVisible(true)}
          >
            <AppText variant="titleLarge" numberOfLines={1} style={{ flexShrink: 1 }}>
              {weekPlan?.name || t("myPlan")}
            </AppText>
            <ChevronDown size={20} color={colors.textPrimary} />
          </Pressable>
          <View style={trainStyles.headerActions}>
            <Pressable
              style={[trainStyles.iconButton, { backgroundColor: colors.accent }]}
              onPress={() => setPremiumVisible(true)}
              accessibilityRole="button"
              accessibilityLabel={access.isPremium ? t("a11y.premium") : t("a11y.goPremium")}
            >
              <Crown size={20} color={colors.textOnAccent} />
            </Pressable>
            <Pressable
              style={[trainStyles.iconButton, { backgroundColor: colors.bgSurface }]}
              onPress={() => setCalendarVisible(true)}
              accessibilityRole="button"
              accessibilityLabel={t("a11y.openCalendar")}
            >
              <Calendar size={20} color={colors.textPrimary} />
            </Pressable>
          </View>
        </View>

        {/* ---- Filter chips ---- */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={trainStyles.filtersRow}
        >
          <View style={trainStyles.filterChip}>
            <AppText variant="labelLarge">
              {t("musclesCount", { n: new Set(exercises.map((e) => e.mainMuscle)).size })}
            </AppText>
            <ChevronDown size={14} color={colors.textSecondary} />
          </View>
          <View style={trainStyles.filterChip}>
            <AppText variant="labelLarge">
              {estimatedMinutes > 0 ? t("minRange", { from: estimatedMinutes, to: estimatedMinutes + 10 }) : "—"}
            </AppText>
            <ChevronDown size={14} color={colors.textSecondary} />
          </View>
        </ScrollView>

        {/* ---- Week calendar strip ---- */}
        <View style={trainStyles.weekStrip}>
          {weekDates.map((d) => {
            const isSelected = d.dayIndex === selectedDay;
            const dayPlan = weekPlan?.days[d.dayIndex];
            const hasWorkout = dayPlan ? !dayPlan.isRest : false;

            return (
              <Pressable
                key={d.dayIndex}
                style={[
                  trainStyles.dayPill,
                  { backgroundColor: isSelected ? colors.accent : "transparent" },
                ]}
                onPress={() => handleDayPress(d.dayIndex)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
              >
                <AppText variant="caption" color={isSelected ? "textOnAccent" : "textSecondary"}>
                  {t(`weekdaysShort.${d.dayIndex}`)}
                </AppText>
                <AppText variant="titleSmall" color={isSelected ? "textOnAccent" : "textPrimary"}>
                  {d.date}
                </AppText>
                <View
                  style={[
                    trainStyles.dayDot,
                    {
                      backgroundColor: !hasWorkout
                        ? "transparent"
                        : isSelected
                          ? colors.textOnAccent
                          : colors.accent,
                    },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>

        {/* ---- Week / Phase label ---- */}
        {weekPlan && (
          <AppText variant="labelLarge" color="accent" style={{ textAlign: "center" }}>
            {t("weekPhase", { week: weekPlan.weekNumber, total: weekPlan.totalWeeks, phase: weekPlan.phaseName })}
          </AppText>
        )}

        {/* ---- TODAY'S WORKOUT ---- */}
        <View style={trainStyles.todaySection}>
          <AppText variant="caption" color="textSecondary" style={{ letterSpacing: 1 }}>
            {t("todaysWorkout")}
          </AppText>
          <AppText variant="titleMedium">{workoutLabel}</AppText>
        </View>

        {isRest ? (
          <View style={trainStyles.restCard}>
            <Text style={{ fontSize: 48 }}>😴</Text>
            <AppText variant="titleMedium">{t("restDay")}</AppText>
            <AppText variant="bodyMedium" color="textSecondary" style={{ textAlign: "center" }}>
              {t("restDayHint")}
            </AppText>
          </View>
        ) : (
          <>
            {/* ---- Stats row ---- */}
            <View style={trainStyles.statsRow}>
              <View style={trainStyles.statItem}>
                <Zap size={16} color={colors.accent} />
                <AppText variant="labelLarge">{t("exercisesCount", { count: exercises.length })}</AppText>
              </View>
              <View style={trainStyles.statItem}>
                <Clock size={16} color={colors.accent} />
                <AppText variant="labelLarge">{t("minutes", { value: estimatedMinutes })}</AppText>
              </View>
              <View style={trainStyles.statItem}>
                <Flame size={16} color={colors.accent} />
                <AppText variant="labelLarge">{t("calories", { value: estimatedCal })}</AppText>
              </View>
            </View>

            {/* ---- Straight sets or alternating pairs ---- */}
            <View style={{ gap: spacing.sm }}>
              <View style={trainStyles.filtersRow}>
                <Chip label={t("style.straight")} selected={s.trainingStyle === "straight"} onPress={() => s.setTrainingStyle("straight")} />
                <Chip label={t("style.alternate")} selected={s.trainingStyle === "alternate"} onPress={() => s.setTrainingStyle("alternate")} />
              </View>
              <AppText variant="bodyMedium" color="textSecondary">
                {t(s.trainingStyle === "alternate" ? "style.alternateHint" : "style.straightHint")}
              </AppText>
            </View>

            {/* ---- Exercise cards ---- */}
            {exercises.map((ex) => (
              <Pressable
                key={ex.instanceId}
                style={trainStyles.exerciseCard}
                onPress={() => router.push(`/exercise/${ex.exerciseId}`)}
              >
                <View style={trainStyles.exerciseThumb}>
                  {ex.gif ? (
                    <Image
                      source={getExerciseImageSource(ex.gif)}
                      style={trainStyles.exerciseThumbImg}
                      contentFit="cover"
                    />
                  ) : (
                    <Dumbbell size={22} color={colors.accent} />
                  )}
                </View>
                <View style={trainStyles.exerciseInfo}>
                  <AppText variant="titleSmall" numberOfLines={1}>
                    {exerciseTitle(ex.exerciseId, ex.title)}
                  </AppText>
                  <AppText variant="bodyMedium" color="textSecondary">
                    {t("setsReps", { count: ex.sets, reps: ex.reps })}
                    {ex.restSeconds
                      ? t("restSuffix", { seconds: ex.superset ? pairedRest(ex.restSeconds) : ex.restSeconds })
                      : ""}
                  </AppText>
                  {ex.superset ? (
                    <AppText variant="caption" color="accent">
                      {t("style.pair", { n: [...new Set(exercises.flatMap((e) => e.superset ?? []))].indexOf(ex.superset) + 1 })}
                    </AppText>
                  ) : null}
                </View>
                <View style={trainStyles.infoButton}>
                  <Info size={18} color={colors.accent} />
                </View>
              </Pressable>
            ))}
          </>
        )}

        {/* Spacer so the last card clears the button and the floating tab bar */}
        <View style={{ height: 160 }} />
      </ScrollView>

      {/* ---- Start workout CTA ---- */}
      {!isRest && exercises.length > 0 && (
        <View style={trainStyles.ctaContainer} pointerEvents="box-none">
          <Button label={t("startWorkout")} onPress={handleStartWorkout} />
        </View>
      )}

      {/* ---- Plan Dropdown Modal ---- */}
      <Modal visible={planDropdownVisible} transparent animationType="fade">
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setPlanDropdownVisible(false)}
        >
          <View style={styles.dropdownMenu}>
            <Text style={styles.dropdownTitle}>{t("switchPlan")}</Text>
            {s.plans.map(p => (
              <View key={p.id} style={{ flexDirection: "row", alignItems: "center" }}>
                <Pressable
                  style={[styles.dropdownItem, s.activePlanId === p.id && styles.dropdownItemActive, { flex: 1 }]}
                  onPress={() => {
                    s.setActivePlan(p.id);
                    setPlanDropdownVisible(false);
                  }}
                >
                  <Text style={[styles.dropdownItemText, s.activePlanId === p.id && styles.dropdownItemTextActive]}>
                    {p.name}
                  </Text>
                </Pressable>
                {/* Edit plan button */}
                <Pressable
                  style={{ padding: 10 }}
                  onPress={() => {
                    setPlanDropdownVisible(false);
                    router.push((`/plan/new?planId=${p.id}`) as any);
                  }}
                >
                  <Edit3 size={16} color={theme.neon} />
                </Pressable>
                {s.plans.length > 1 && (
                  <Pressable
                    style={{ padding: 10 }}
                    onPress={() => {
                      Alert.alert(
                        t("deletePlanTitle"),
                        t("deletePlanMessage", { name: p.name }),
                        [
                          { text: t("cancel"), style: "cancel" },
                          {
                            text: t("delete"),
                            style: "destructive",
                            onPress: () => s.deletePlan(p.id)
                          }
                        ]
                      );
                    }}
                  >
                    <Trash2 size={18} color={theme.danger} />
                  </Pressable>
                )}
              </View>
            ))}
            {onboarded && (access.canCreatePlan || s.plans.some((p) => p.id === SMART_PLAN_ID)) && (
              <Pressable
                style={styles.dropdownAddBtn}
                onPress={() => {
                  setPlanDropdownVisible(false);
                  // Let the dropdown modal finish dismissing before the alert (iOS).
                  setTimeout(() => {
                    Alert.alert(t("rebuild.title"), t("rebuild.message"), [
                      { text: t("cancel"), style: "cancel" },
                      { text: t("rebuild.confirm"), onPress: () => s.generateFromOnboarding(useOnboardingStore.getState()) },
                    ]);
                  }, 350);
                }}
              >
                <RefreshCw size={16} color={theme.neon} />
                <Text style={styles.dropdownAddText}>{t("rebuild.title")}</Text>
              </Pressable>
            )}
            <Pressable
              style={styles.dropdownAddBtn}
              onPress={() => {
                setPlanDropdownVisible(false);
                if (!access.canCreatePlan) {
                  // Let the dropdown modal finish dismissing before presenting the paywall (iOS can't stack modals).
                  setTimeout(() => setPaywallReason("plan_limit"), 350);
                  return;
                }
                router.push("/plan/new" as any);
              }}
            >
              {access.canCreatePlan ? (
                <Plus size={16} color={theme.neon} />
              ) : (
                <Lock size={16} color={theme.neon} />
              )}
              <Text style={styles.dropdownAddText}>{t("addNewPlan")}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      <PremiumPopup
        visible={paywallReason !== null || premiumVisible}
        reason={paywallReason ?? undefined}
        onClose={() => {
          setPaywallReason(null);
          setPremiumVisible(false);
        }}
      />

      {/* ---- Calendar Modal ---- */}
      <Modal visible={calendarVisible} transparent animationType="fade">
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setCalendarVisible(false)}
        >
          <Pressable style={styles.calendarModalContent} onPress={() => { }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <Text style={styles.calendarTitle}>{monthTitle}</Text>
              <Pressable onPress={() => setCalendarVisible(false)}>
                <X size={24} color={theme.text} />
              </Pressable>
            </View>

            <View style={styles.streakContainer}>
              <Flame size={20} color={theme.neon} />
              <Text style={styles.streakText}>
                {t("workoutsThisWeek", { count: workoutsThisWeek.length })}
              </Text>
            </View>

            <View style={styles.calendarHeaderRow}>
              {[0, 1, 2, 3, 4, 5, 6].map((day) => (
                <Text key={day} style={styles.calendarDayHeader}>
                  {t(`weekdaysShort.${day}`)}
                </Text>
              ))}
            </View>

            <View style={styles.calendarGrid}>
              {calendarDays.map((d, i) => {
                if (!d) return <View key={`empty-${i}`} style={styles.calendarCell} />;

                const hasWorkedOut = history.some((h) => isSameDay(new Date(h.completedAt), d));
                const isToday = isSameDay(today, d);

                return (
                  <View key={d.toString()} style={[styles.calendarCell, hasWorkedOut && styles.calendarCellWorkedOut]}>
                    <Text style={[styles.calendarCellText, hasWorkedOut && styles.calendarCellTextWorkedOut, isToday && styles.calendarCellTextToday]}>
                      {d.getDate()}
                    </Text>
                  </View>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const trainStyles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 40,
    gap: spacing.md,
  },
  headerTitle: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexShrink: 1 },
  headerActions: { flexDirection: "row", gap: spacing.sm },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  filtersRow: { flexDirection: "row", gap: spacing.sm, paddingVertical: spacing.xs },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    height: 36,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.full,
    backgroundColor: colors.bgSurface,
  },
  weekStrip: { flexDirection: "row", justifyContent: "space-between", paddingVertical: spacing.sm },
  dayPill: {
    width: 44,
    alignItems: "center",
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
  },
  dayDot: { width: 5, height: 5, borderRadius: 3 },
  todaySection: { gap: spacing.xs, paddingTop: spacing.sm },
  restCard: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    padding: spacing["3xl"],
    alignItems: "center",
    gap: spacing.sm,
  },
  statsRow: { flexDirection: "row", gap: spacing.xl, paddingVertical: spacing.sm },
  statItem: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  exerciseCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.bgSurface,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.md,
  },
  exerciseThumb: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    backgroundColor: colors.bgInset,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  exerciseThumbImg: { width: 56, height: 56 },
  exerciseInfo: { flex: 1, gap: spacing.xs },
  infoButton: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.bgInset,
    alignItems: "center",
    justifyContent: "center",
  },
  // Sits above the floating tab bar (see src/app/(tabs)/_layout.tsx).
  ctaContainer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 104,
    paddingHorizontal: spacing.xl,
  },
});

const libStyles = StyleSheet.create({
  content: { paddingHorizontal: spacing.xl, paddingBottom: 120, gap: spacing.md },
  headerBlock: { gap: spacing.md, paddingBottom: spacing.xs },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: spacing.md },
  crownButton: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    height: 52,
    borderRadius: radius.full,
    backgroundColor: colors.bgSurface,
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
  },
  searchInput: { flex: 1, color: colors.textPrimary, fontFamily: fonts.jakartaRegular, fontSize: 14, padding: 0 },
  chipRow: { gap: spacing.sm },
  card: {
    flexDirection: "row",
    backgroundColor: colors.bgSurface,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.lg,
  },
  cover: {
    // Square, so the program artwork (square, with its title in it) is not cropped.
    width: 112,
    height: 112,
    alignSelf: "center",
    borderRadius: radius.md,
    backgroundColor: colors.bgInset,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  coverImage: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  lockCorner: { position: "absolute", right: spacing.sm, bottom: spacing.sm, width: 32, height: 32 },
  coverDim: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(20,20,26,0.35)" },
  lockCircle: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    backgroundColor: colors.bgSurface,
    alignItems: "center",
    justifyContent: "center",
  },
  cardBody: { flex: 1, gap: spacing.xs },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  crownBadge: {
    width: 28,
    height: 28,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  tags: { flexDirection: "row", flexWrap: "nowrap", gap: spacing.xs, paddingTop: spacing.sm, overflow: "hidden" },
  tag: {
    height: 26,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.bgInset,
    justifyContent: "center",
    flexShrink: 1,
  },
  levelRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingTop: spacing.xs },
});

/* ===== OTHER SCREENS (unchanged logic) ===== */

// Raw filter values (used for filtering); the chips show translated text via `library:levels.*` / `library:dayFilters.*`.
const LIBRARY_LEVELS = ["All", "Beginner", "Intermediate", "Advanced"] as const;
const LIBRARY_DAYS = [
  { id: "all", match: (_n: number) => true },
  { id: "1", match: (n: number) => n === 1 },
  { id: "2", match: (n: number) => n === 2 },
  { id: "3", match: (n: number) => n === 3 },
  { id: "4plus", match: (n: number) => n >= 4 },
] as const;
/** Keys under `library:levels.*` for a raw level. */
const levelKey = (level: string) => level.toLowerCase();
/** Key under `library:equipment.*` for a program's raw equipment ("Full gym" / "At home"). */
const programEquipmentKey = (equipment: Program["equipment"]) => (equipment === "Full gym" ? "fullGym" : "atHome");
const LEVEL_BARS: Record<ProgramLevel, number> = { Beginner: 1, Intermediate: 2, Advanced: 3 };
const BAR_HEIGHTS = { sm: [4, 7, 10], md: [6, 10, 14] } as const;

/** Three-bar difficulty indicator; `level` is Beginner / Intermediate / Advanced (anything else shows one bar). */
function LevelBars({ level, size = "md" }: { level: string; size?: "sm" | "md" }) {
  const filled = LEVEL_BARS[level as ProgramLevel] ?? 1;
  const heights = BAR_HEIGHTS[size];
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 2, height: heights[2] }}>
      {heights.map((h, i) => (
        <View
          key={h}
          style={{ width: 3, height: h, borderRadius: 2, backgroundColor: i < filled ? colors.accent : colors.textMuted }}
        />
      ))}
    </View>
  );
}
const toTitleCase = (t: string) => t.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, sep, c) => sep + c.toUpperCase());

export function LibraryScreen() {
  const { t } = useTranslation("library");
  const language = useLanguage();
  const displayTitle = (title: string) => (language === "en" ? toTitleCase(title) : title);
  const [query, setQuery] = useState("");
  const [paywallReason, setPaywallReason] = useState<PaywallReason | null>(null);
  const access = usePremiumAccess();

  // Warm the rewarded ad so "Watch an ad to unlock" is ready by the time a locked workout is opened.
  useEffect(() => {
    preloadRewarded();
  }, []);

  // Where ads run, a locked workout opens its page, which offers "Watch an ad to unlock" alongside Premium.
  // Elsewhere (no ads) it goes straight to the paywall, as before.
  const openLockedWorkout = (workoutId: string) =>
    ADS_SUPPORTED ? router.push(`/workout/${workoutId}` as any) : setPaywallReason("prepared_workout");

  const [level, setLevel] = useState<(typeof LIBRARY_LEVELS)[number]>("All");
  const [days, setDays] = useState<(typeof LIBRARY_DAYS)[number]["id"]>("all");

  const programs = useMemo(() => {
    const q = query.trim().toLowerCase();
    const dayFilter = LIBRARY_DAYS.find((d) => d.id === days)!;
    return PROGRAMS.filter((w) => {
      if (level !== "All" && w.level !== level) return false;
      if (!dayFilter.match(w.days.length)) return false;
      if (!q) return true;
      const local = localizedProgram(w);
      return [
        local.title,
        local.subtitle,
        local.category,
        local.focus,
        t(`equipment.${programEquipmentKey(w.equipment)}`),
        t(`levels.${levelKey(w.level)}`),
        w.title,
        w.subtitle,
        w.equipment,
        w.level,
      ].some((text) => text.toLowerCase().includes(q));
    }).map(localizedProgram);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, level, days, language]);

  return (
    <View style={styles.discoverPage}>
      <SafeAreaView style={{ flex: 1 }}>
        <FlatList
          data={programs}
          keyExtractor={(item) => item.id}
          contentContainerStyle={libStyles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <View style={libStyles.headerBlock}>
              <View style={libStyles.header}>
                <AppText variant="titleLarge">{t("title")}</AppText>
                <Pressable
                  style={libStyles.crownButton}
                  onPress={() => setPaywallReason("prepared_workout")}
                  accessibilityRole="button"
                  accessibilityLabel={access.isPremium ? t("a11y.premium") : t("a11y.goPremium")}
                >
                  <Crown size={22} color={colors.textOnAccent} />
                </Pressable>
              </View>

              <View style={libStyles.search}>
                <TextInput
                  placeholder={t("searchPlaceholder")}
                  placeholderTextColor={colors.textMuted}
                  value={query}
                  onChangeText={setQuery}
                  returnKeyType="search"
                  style={libStyles.searchInput}
                />
                <Search color={colors.textSecondary} size={20} />
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={libStyles.chipRow}>
                {LIBRARY_LEVELS.map((l) => (
                  <Chip key={l} label={t(`levels.${levelKey(l)}`)} selected={level === l} onPress={() => setLevel(l)} />
                ))}
              </ScrollView>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={libStyles.chipRow}>
                {LIBRARY_DAYS.map((d) => (
                  <Chip key={d.id} label={t(`dayFilters.${d.id}`)} selected={days === d.id} onPress={() => setDays(d.id)} />
                ))}
              </ScrollView>
            </View>
          }
          ListEmptyComponent={
            <AppText variant="bodyMedium" color="textSecondary" style={{ textAlign: "center", paddingTop: spacing["3xl"] }}>
              {t("empty")}
            </AppText>
          }
          renderItem={({ item }) => {
            const locked = access.isPreparedWorkoutLocked(programIndex(item.id), item.id);
            return (
              <Pressable
                style={libStyles.card}
                onPress={() => (locked ? openLockedWorkout(item.id) : router.push(`/workout/${item.id}` as any))}
                accessibilityRole="button"
                accessibilityLabel={`${item.title}, ${t(`levels.${levelKey(item.level)}`)}${locked ? `, ${t("a11y.premium")}` : ""}`}
              >
                {/* Cover picture; programs without one yet show an inset placeholder. */}
                <View style={libStyles.cover}>
                  {getProgramImage(item.id) ? (
                    <Image source={getProgramImage(item.id)} style={libStyles.coverImage} contentFit="cover" transition={200} />
                  ) : null}
                  {locked ? (
                    <>
                      {getProgramImage(item.id) ? <View style={libStyles.coverDim} /> : null}
                      <View style={[libStyles.lockCircle, getProgramImage(item.id) ? libStyles.lockCorner : null]}>
                        <Lock size={getProgramImage(item.id) ? 16 : 22} color={colors.accent} />
                      </View>
                    </>
                  ) : getProgramImage(item.id) ? null : (
                    <Dumbbell size={40} color={colors.textMuted} />
                  )}
                </View>

                <View style={libStyles.cardBody}>
                  <View style={libStyles.titleRow}>
                    <AppText variant="titleSmall" numberOfLines={1} style={{ flex: 1 }}>
                      {displayTitle(item.title)}
                    </AppText>
                    {locked ? (
                      <View style={libStyles.crownBadge}>
                        <Crown size={14} color={colors.textOnAccent} />
                      </View>
                    ) : null}
                  </View>
                  <AppText variant="bodyMedium" color="textSecondary">
                    {item.subtitle}
                  </AppText>
                  {/* A single fixed line of tags (no scrolling, so swipes on the list never get stuck here). */}
                  <View style={libStyles.tags}>
                    {[
                      t("weeksCount", { count: item.programLength }),
                      t("daysPerWeek", { count: item.days.length }),
                    ].map((tag) => (
                      <View key={tag} style={libStyles.tag}>
                        <AppText variant="labelMedium" color="textSecondary" numberOfLines={1}>
                          {tag}
                        </AppText>
                      </View>
                    ))}
                  </View>
                  <View style={libStyles.levelRow}>
                    <LevelBars level={item.level} />
                    <AppText variant="labelMedium" color="textSecondary">
                      {t(`levelsCard.${levelKey(item.level)}`)}
                    </AppText>
                  </View>
                </View>
              </Pressable>
            );
          }}
        />
      </SafeAreaView>

      <PremiumPopup
        visible={paywallReason !== null}
        reason={paywallReason ?? undefined}
        onClose={() => setPaywallReason(null)}
      />
    </View>
  );
}

const ALL_MUSCLES_LABEL = "All";

/** Raw difficulty -> key under `exercises:difficulty.*` (display text is "Easy" / "Intermediate" / "Hard"). */
const difficultyKey = (difficulty: string) => difficulty.toLowerCase();

export function BuilderScreen() {
  const { t } = useTranslation("exercises");
  const language = useLanguage();
  const g = useGlossary();
  const difficultyLabel = (difficulty: string) =>
    ["Beginner", "Intermediate", "Advanced"].includes(difficulty) ? t(`difficulty.${difficultyKey(difficulty)}`) : difficulty;
  const [query, setQuery] = useState("");
  const [selectedMuscle, setSelectedMuscle] = useState<string>(ALL_MUSCLES_LABEL);
  const [selectedCategory, setSelectedCategory] = useState<string>("All");

  const allExercises = useMemo(() => filterExercises({ includeExcluded: true }), []);

  const muscles = useMemo(() => {
    const set = new Set(allExercises.map((e) => e.targets?.[0] ?? "Unknown"));
    return [ALL_MUSCLES_LABEL, ...Array.from(set).filter(Boolean).sort()];
  }, [allExercises]);

  const categories = useMemo(() => {
    const set = new Set(allExercises.map((e) => e.category));
    return ["All", ...Array.from(set).filter(Boolean).sort()];
  }, [allExercises]);

  const filtered = useMemo(() => {
    return allExercises.filter((e) => {
      const matchesMuscle =
        selectedMuscle === ALL_MUSCLES_LABEL ||
        (e.targets?.[0] ?? "") === selectedMuscle;
      const matchesCategory =
        selectedCategory === "All" || e.category === selectedCategory;
      const q = query.trim().toLowerCase();
      const matchesQuery =
        !q ||
        exerciseSearchText(e._id, e.title).includes(q) ||
        e.category.toLowerCase().includes(q) ||
        g("category", e.category).toLowerCase().includes(q) ||
        e.targets.some((m) => m.toLowerCase().includes(q) || g("muscle", m).toLowerCase().includes(q)) ||
        e.equipment.some((eq) => eq.toLowerCase().includes(q) || g("equipment", eq).toLowerCase().includes(q));
      return matchesMuscle && matchesCategory && matchesQuery;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allExercises, selectedMuscle, selectedCategory, query, language]);

  return (
    <SafeAreaView style={exStyles.root}>
      <StatusBar barStyle="light-content" />
      <FlatList
        data={filtered}
        keyExtractor={(e) => e._id}
        contentContainerStyle={exStyles.listContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={exStyles.headerBlock}>
            <AppText variant="titleLarge" style={{ paddingTop: spacing.md }}>
              {t("titleLead")} <AppText variant="titleLarge" color="accent">{t("titleAccent")}</AppText>
            </AppText>

            <View style={libStyles.search}>
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={t("searchPlaceholder")}
                placeholderTextColor={colors.textMuted}
                style={libStyles.searchInput}
                returnKeyType="search"
              />
              {query.length > 0 ? (
                <Pressable onPress={() => setQuery("")} accessibilityRole="button" accessibilityLabel={t("clearSearch")}>
                  <X color={colors.textSecondary} size={20} />
                </Pressable>
              ) : (
                <Search color={colors.textSecondary} size={20} />
              )}
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={libStyles.chipRow}>
              {muscles.map((m) => (
                <Chip key={m} dot label={m === ALL_MUSCLES_LABEL ? t("all") : g("muscle", m)} selected={m === selectedMuscle} onPress={() => setSelectedMuscle(m)} />
              ))}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={libStyles.chipRow}>
              {categories.map((cat) => (
                <Chip key={cat} label={cat === "All" ? t("all") : g("category", cat)} selected={cat === selectedCategory} onPress={() => setSelectedCategory(cat)} />
              ))}
            </ScrollView>

            <View style={exStyles.legend}>
              <AppText variant="caption" color="textSecondary">
                {t("difficulty.title")}
              </AppText>
              {(["Beginner", "Intermediate", "Advanced"] as const).map((level) => (
                <View key={level} style={exStyles.legendItem}>
                  <LevelBars level={level} size="sm" />
                  <AppText variant="caption" color="textSecondary">
                    {difficultyLabel(level)}
                  </AppText>
                </View>
              ))}
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={exStyles.empty}>
            <Dumbbell color={colors.textMuted} size={40} />
            <AppText variant="titleSmall">{t("emptyTitle")}</AppText>
            <AppText variant="bodyMedium" color="textSecondary">
              {t("emptyHint")}
            </AppText>
          </View>
        }
        renderItem={({ item: e }) => {
          const muscle = e.targets?.[0] ?? "Unknown";
          return (
            <Pressable
              style={exStyles.card}
              onPress={() => router.push(`/exercise/${e._id}` as any)}
              accessibilityRole="button"
              accessibilityLabel={`${exerciseTitle(e._id, e.title)}, ${difficultyLabel(e.difficulty)}`}
            >
              <View style={exStyles.thumb}>
                {e.image ? (
                  <Image source={getExerciseImageSource(e.image)} style={exStyles.thumbImg} contentFit="contain" transition={200} />
                ) : (
                  <Dumbbell color={colors.textMuted} size={32} />
                )}
              </View>

              <View style={exStyles.cardBody}>
                <AppText variant="titleSmall" numberOfLines={2}>
                  {exerciseTitle(e._id, e.title)}
                </AppText>
                <View style={exStyles.tags}>
                  <View style={exStyles.tag}>
                    <View style={exStyles.tagDot} />
                    <AppText variant="labelMedium" color="accent">
                      {g("muscle", muscle)}
                    </AppText>
                  </View>
                  <View style={exStyles.tag}>
                    <AppText variant="labelMedium">{g("category", e.category)}</AppText>
                  </View>
                </View>
                {e.equipment?.length > 0 ? (
                  <AppText variant="caption" color="textSecondary" numberOfLines={1}>
                    {e.equipment.map((eq) => g("equipment", eq)).join(" · ")}
                  </AppText>
                ) : null}
              </View>

              <View style={exStyles.diffCircle}>
                <LevelBars level={e.difficulty} />
              </View>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

function MuscleTag({ label, primary }: { label: string; primary?: boolean }) {
  return (
    <View style={[exStyles.muscleTag, { backgroundColor: primary ? colors.accent : colors.bgSurface }]}>
      <View style={[exStyles.tagDot, { backgroundColor: primary ? colors.textOnAccent : colors.accent }]} />
      <AppText variant="labelLarge" color={primary ? "textOnAccent" : "textPrimary"}>
        {label}
      </AppText>
    </View>
  );
}

export function ExerciseDetail({ id }: { id: string }) {
  const { t } = useTranslation("exercises");
  const g = useGlossary();
  const e = getExerciseById(id);
  const [imgError, setImgError] = useState(false);
  const insets = useSafeAreaInsets();

  if (!e)
    return (
      <View style={detailStyles.notFound}>
        <Dumbbell color={theme.muted} size={48} />
        <Text style={detailStyles.notFoundText}>{t("detail.notFound")}</Text>
      </View>
    );

  const primary = e.primary_muscles?.length ? e.primary_muscles : [e.mainMuscle ?? e.targets?.[0]].filter(Boolean) as string[];
  const secondary = e.secondary_muscles ?? [];
  const known = ["Beginner", "Intermediate", "Advanced"].includes(e.difficulty);
  const difficultyLabel = known ? t(`difficulty.${difficultyKey(e.difficulty)}`) : e.difficulty;
  const steps = exerciseSteps(e._id, e.steps);

  return (
    <View style={exStyles.root}>
      <StatusBar barStyle="light-content" />

      <SafeAreaView edges={["top"]}>
        <View style={progStyles.header}>
          <Pressable
            style={progStyles.backButton}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel={t("detail.back")}
          >
            <ArrowLeft size={20} color={colors.textPrimary} />
          </Pressable>

        </View>
      </SafeAreaView>

      <ScrollView
        contentContainerStyle={[exStyles.detailContent, { paddingBottom: spacing["3xl"] + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={exStyles.cover}>
          {imgError || !e.image ? (
            <Dumbbell color={colors.textMuted} size={48} />
          ) : (
            <Image
              source={getExerciseImageSource(e.image)}
              style={exStyles.coverImg}
              contentFit="contain"
              transition={400}
              onError={() => setImgError(true)}
            />
          )}
        </View>

        <View style={{ gap: spacing.sm }}>
          <AppText variant="titleLarge">{exerciseTitle(e._id, e.title)}</AppText>
          <AppText variant="bodyLarge" color="textSecondary">
            {t("detail.summary", {
              category: g("category", e.category),
              muscles: primary.map((m) => g("muscle", m)).join(", ").toLowerCase(),
            })}
          </AppText>
        </View>

        <View style={exStyles.diffCard}>
          <View style={exStyles.diffIcon}>
            <LevelBars level={e.difficulty} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="caption" color="textSecondary">
              {t("difficulty.title")}
            </AppText>
            <AppText variant="titleSmall">{difficultyLabel}</AppText>
          </View>
          <AppText variant="bodyMedium" color="textSecondary">
            {known ? t(`detail.lifterNote.${difficultyKey(e.difficulty)}`) : ""}
          </AppText>
        </View>

        {e.equipment?.length > 0 && (
          <View style={{ gap: spacing.md }}>
            <AppText variant="titleSmall">{t("detail.equipment")}</AppText>
            <View style={exStyles.wrapRow}>
              {e.equipment.map((eq) => (
                <View key={eq} style={exStyles.equipTag}>
                  <AppText variant="labelLarge">{g("equipment", eq)}</AppText>
                </View>
              ))}
            </View>
          </View>
        )}

        <View style={{ gap: spacing.md }}>
          <AppText variant="titleSmall">{t("detail.musclesWorked")}</AppText>
          <View style={{ gap: spacing.sm }}>
            <AppText variant="caption" color="textSecondary">
              {t("detail.primary")}
            </AppText>
            <View style={exStyles.wrapRow}>
              {primary.map((m) => (
                <MuscleTag key={m} label={g("muscle", m)} primary />
              ))}
            </View>
          </View>
          {secondary.length > 0 && (
            <View style={{ gap: spacing.sm }}>
              <AppText variant="caption" color="textSecondary">
                {t("detail.secondary")}
              </AppText>
              <View style={exStyles.wrapRow}>
                {secondary.map((m) => (
                  <MuscleTag key={m} label={g("muscle", m)} />
                ))}
              </View>
            </View>
          )}
        </View>

        <OneRepMaxCard exercise={e} />

        <View style={{ gap: spacing.md }}>
          <View style={exStyles.howHeader}>
            <AppText variant="titleSmall">{t("detail.howTo")}</AppText>
            <AppText variant="labelMedium" color="textSecondary">
              {t("detail.stepsCount", { count: steps.length })}
            </AppText>
          </View>
          <View style={exStyles.steps}>
            {steps.map((step, i) => (
              <View key={i} style={exStyles.stepRow}>
                <View style={exStyles.stepNum}>
                  <AppText variant="labelLarge" color="textOnAccent">
                    {i + 1}
                  </AppText>
                </View>
                <AppText variant="bodyLarge" style={{ flex: 1 }}>
                  {step}
                </AppText>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

export function WorkoutDetailScreen({ id }: { id: string }) {
  const { t } = useTranslation("library");
  const language = useLanguage();
  const g = useGlossary();
  const rawWorkout = getProgram(id);
  // Translated copy of the program (title, subtitle, description, focus, category, day labels) for display and enrolling.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const workout = useMemo(() => (rawWorkout ? localizedProgram(rawWorkout) : undefined), [rawWorkout, language]);
  const s = useWorkoutStore();
  const insets = useSafeAreaInsets();
  const access = usePremiumAccess();
  const locked = workout ? access.isPreparedWorkoutLocked(programIndex(workout.id), workout.id) : false;
  // Where ads run, a locked workout shows the unlock options first and the paywall opens only when the
  // user picks Premium. Without ads there is nothing else to offer, so it opens straight away, as before.
  const [paywallReason, setPaywallReason] = useState<PaywallReason | null>(
    locked && !ADS_SUPPORTED ? "prepared_workout" : null,
  );
  const rewardedStatus = useRewardedStatus();
  const [adBusy, setAdBusy] = useState(false);
  const [adMessage, setAdMessage] = useState<string | null>(null);

  // Keep a rewarded ad loading whenever the unlock options are on screen.
  useEffect(() => {
    if (locked) preloadRewarded();
  }, [locked]);

  if (!workout) {
    return (
      <View style={detailStyles.notFound}>
        <Dumbbell color={theme.muted} size={48} />
        <Text style={detailStyles.notFoundText}>{t("detail.notFound")}</Text>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: theme.neon, marginTop: 20 }}>{t("detail.goBack")}</Text>
        </Pressable>
      </View>
    );
  }

  // Free users can't open prepared workouts beyond the first few, even via a direct link. They can unlock
  // one by watching a rewarded ad (shown only after they tap the button) or by going Premium.
  if (locked) {
    const adLoading = rewardedStatus === "idle" || rewardedStatus === "loading";
    const watchDisabled = adBusy || adLoading;
    const watchLabel = adBusy
      ? t("premium:rewarded.opening")
      : adLoading
        ? t("premium:rewarded.loading")
        : rewardedStatus === "unavailable"
          ? t("premium:rewarded.retry")
          : t("premium:rewarded.watch");
    const unlockHours = Math.round(REWARDED_UNLOCK_MS / (60 * 60 * 1000));

    const handleWatchAd = async () => {
      if (adBusy) return;
      setAdMessage(null);
      if (rewardedStatus === "unavailable") return preloadRewarded(); // retry loading
      setAdBusy(true);
      const result = await showRewardedForWorkout(workout.id);
      setAdBusy(false);
      // "earned": the unlock is already stored, so `locked` flips and this screen becomes the workout.
      if (result === "not_earned") setAdMessage(t("premium:rewarded.notEarned"));
      if (result === "unavailable") setAdMessage(t("premium:rewarded.noAd"));
    };

    return (
      <View style={detailStyles.notFound}>
        <Lock color={theme.neon} size={48} />
        <Text style={detailStyles.notFoundText}>{t("premium:rewarded.premiumWorkout", { title: workout.title })}</Text>
        {ADS_SUPPORTED && (
          <View style={detailStyles.unlockAdWrap}>
            <Pressable
              onPress={handleWatchAd}
              disabled={watchDisabled}
              accessibilityRole="button"
              accessibilityState={{ disabled: watchDisabled, busy: watchDisabled }}
              style={[detailStyles.unlockAdBtn, watchDisabled && { opacity: 0.55 }]}
            >
              {watchDisabled ? (
                <ActivityIndicator size="small" color={theme.background} />
              ) : (
                <Play size={16} color={theme.background} />
              )}
              <Text style={detailStyles.unlockAdBtnText}>{watchLabel}</Text>
            </Pressable>
            <Text style={detailStyles.unlockAdNote}>{adMessage ?? t("premium:rewarded.freeFor", { count: unlockHours })}</Text>
          </View>
        )}
        <Pressable onPress={() => setPaywallReason("prepared_workout")}>
          <Text style={{ color: theme.neon, marginTop: 20, fontWeight: "800" }}>{t("premium:rewarded.unlockWithPremium")}</Text>
        </Pressable>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: theme.muted, marginTop: 16 }}>{t("detail.goBack")}</Text>
        </Pressable>
        <PremiumPopup
          visible={paywallReason !== null}
          reason={paywallReason ?? undefined}
          onClose={() => setPaywallReason(null)}
        />
      </View>
    );
  }

  const handleEnroll = () => {
    if (!access.canCreatePlan) return setPaywallReason("plan_limit");

    const days: DayPlan[] = Array.from({ length: 7 }, (_, dayIndex) => {
      const programDay = workout.days[workout.recommendedDays.indexOf(dayIndex)];
      return programDay
        ? { dayIndex, label: programDay.label, isRest: false, exercises: buildDayExercises(programDay) }
        : { dayIndex, label: "Rest", isRest: true, exercises: [] }; // raw label; shown translated
    });

    const planId = Math.random().toString(36).slice(2);
    const added = s.addPlan({
      id: planId,
      name: workout.title,
      weekNumber: 1,
      totalWeeks: workout.programLength,
      phaseName: workout.category,
      days,
    });
    if (!added) return setPaywallReason("plan_limit");
    s.setActivePlan(planId);
    Alert.alert(t("enroll.title"), t("enroll.message", { title: workout.title }));
    router.replace("/" as any);
  };

  return (
    <View style={progStyles.root}>
      <StatusBar barStyle="light-content" />

      <SafeAreaView edges={["top"]}>
        <View style={progStyles.header}>
          <Pressable
            style={progStyles.backButton}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel={t("detail.back")}
          >
            <ArrowLeft size={20} color={colors.textPrimary} />
          </Pressable>

        </View>
      </SafeAreaView>

      <ScrollView
        contentContainerStyle={[progStyles.content, { paddingBottom: 96 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Cover picture; programs without one yet show an inset placeholder. */}
        <View style={progStyles.cover}>
          {getProgramImage(workout.id) ? (
            <Image source={getProgramImage(workout.id)} style={progStyles.coverImage} contentFit="cover" transition={200} />
          ) : (
            <Dumbbell size={48} color={colors.textMuted} />
          )}
          <View style={progStyles.coverBadge}>
            <Dumbbell size={16} color={colors.accent} />
            <AppText variant="labelMedium">{t(`equipment.${programEquipmentKey(workout.equipment)}`)}</AppText>
          </View>
        </View>

        <View style={{ gap: spacing.sm }}>
          <AppText variant="titleLarge">{language === "en" ? toTitleCase(workout.title) : workout.title}</AppText>
          <AppText variant="bodyLarge" color="textSecondary">
            {workout.description}
          </AppText>
        </View>

        <View style={progStyles.infoCard}>
          <View style={progStyles.infoRow}>
            <View style={progStyles.infoIcon}>
              <LevelBars level={workout.level} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="caption" color="textSecondary">
                {t("detail.level")}
              </AppText>
              <AppText variant="titleSmall">{t(`levels.${levelKey(workout.level)}`)}</AppText>
            </View>
          </View>
          <View style={progStyles.divider} />
          <View style={progStyles.infoRow}>
            <View style={progStyles.infoIcon}>
              <Dumbbell size={18} color={colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="caption" color="textSecondary">
                {t("detail.equipment")}
              </AppText>
              <AppText variant="titleSmall">{t(`equipment.${programEquipmentKey(workout.equipment)}`)}</AppText>
            </View>
            <AppText variant="bodyMedium" color="textSecondary" numberOfLines={2} style={progStyles.equipmentList}>
              {programEquipment(workout).map((eq) => g("equipment", eq)).join(" · ")}
            </AppText>
          </View>
        </View>

        <View style={progStyles.statsRow}>
          <StatCard
            icon={<Calendar size={20} color={colors.accent} />}
            value={String(workout.programLength)}
            unit={t("units.weeks", { count: workout.programLength })}
            label={t("detail.length")}
          />
          <StatCard
            icon={<CalendarCheck size={20} color={colors.accent} />}
            value={String(workout.days.length)}
            unit={t("units.days", { count: workout.days.length })}
            label={t("detail.daysPerWeek")}
          />
          <StatCard
            icon={<Clock size={20} color={colors.accent} />}
            value={String(programMinutes(workout))}
            unit="min"
            label={t("detail.perWorkout")}
          />
        </View>

        <View style={{ gap: spacing.md }}>
          <AppText variant="titleSmall">{t("detail.recommendedDays")}</AppText>
          <View style={progStyles.weekRow}>
            {WEEK_ORDER.map((dayIndex) => {
              const on = workout.recommendedDays.includes(dayIndex);
              return (
                <View
                  key={dayIndex}
                  style={[progStyles.weekPill, { backgroundColor: on ? colors.accent : colors.bgSurface }]}
                >
                  <AppText variant="labelMedium" color={on ? "textOnAccent" : "textSecondary"}>
                    {t(`weekdays.${dayIndex}`)}
                  </AppText>
                </View>
              );
            })}
          </View>
        </View>

        <View style={progStyles.planHeader}>
          <AppText variant="titleSmall">{t("detail.workoutPlan")}</AppText>
          <AppText variant="labelMedium" color="textSecondary">
            {t("detail.daysCount", { count: workout.days.length })}
          </AppText>
        </View>

        {workout.days.map((day, dayIdx) => (
          <View key={`${day.label}-${dayIdx}`} style={progStyles.dayCard}>
            <View style={progStyles.dayHeader}>
              <View style={progStyles.dayNumber}>
                <AppText variant="titleSmall" color="textOnAccent">
                  {dayIdx + 1}
                </AppText>
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="titleSmall">{day.label}</AppText>
                <AppText variant="bodyMedium" color="textSecondary" numberOfLines={1}>
                  {day.muscles}
                </AppText>
              </View>
              <AppText variant="labelMedium" color="textSecondary">
                {dayMinutes(workout, day)} min
              </AppText>
            </View>
            <View style={progStyles.divider} />
            {buildDayExercises(day).map((item) => (
              <Pressable
                key={item.instanceId}
                style={progStyles.exerciseRow}
                onPress={() => router.push(`/exercise/${item.exerciseId}` as any)}
                accessibilityRole="button"
              >
                <View style={progStyles.exerciseThumb}>
                  {item.gif ? (
                    <Image source={getExerciseImageSource(item.gif)} style={progStyles.exerciseThumbImg} contentFit="cover" />
                  ) : (
                    <Dumbbell size={20} color={colors.textMuted} />
                  )}
                </View>
                <AppText variant="labelLarge" numberOfLines={1} style={{ flex: 1 }}>
                  {exerciseTitle(item.exerciseId, item.title)}
                </AppText>
                <AppText variant="bodyMedium" color="textSecondary">
                  {item.sets} × {item.reps}
                </AppText>
              </Pressable>
            ))}
          </View>
        ))}
      </ScrollView>

      <View style={[progStyles.cta, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
        <Button label={t("detail.startProgram")} onPress={handleEnroll} />
      </View>

      <PremiumPopup
        visible={paywallReason !== null}
        reason={paywallReason ?? undefined}
        onClose={() => setPaywallReason(null)}
      />
    </View>
  );
}

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const progStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgApp },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.bgSurface,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { flex: 1, textAlign: "center" },
  content: { paddingHorizontal: spacing.xl, gap: spacing["2xl"] },
  cover: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: radius.lg,
    backgroundColor: colors.bgSurface,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  coverImage: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  coverBadge: {
    position: "absolute",
    top: spacing.md,
    left: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    height: 28,
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    backgroundColor: colors.bgInset,
  },
  infoCard: { backgroundColor: colors.bgSurface, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
  infoRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  infoIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.bgInset,
    alignItems: "center",
    justifyContent: "center",
  },
  equipmentList: { flexShrink: 1, maxWidth: "45%", textAlign: "right" },
  divider: { height: 1, backgroundColor: colors.bgInset },
  statsRow: { flexDirection: "row", gap: spacing.sm },
  weekRow: { flexDirection: "row", justifyContent: "space-between", gap: spacing.xs },
  weekPill: { flex: 1, height: 64, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  planHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  dayCard: { backgroundColor: colors.bgSurface, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
  dayHeader: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  dayNumber: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  exerciseRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  exerciseThumb: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.bgInset,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  exerciseThumbImg: { width: 44, height: 44 },
  cta: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    backgroundColor: colors.bgApp,
  },
});

/* ================================================================
 *  STYLES
 * ================================================================ */

const styles = StyleSheet.create({
  /* -- Calendar Modal -- */
  calendarModalContent: {
    backgroundColor: theme.surface,
    borderRadius: 20,
    padding: 24,
    width: '90%',
    maxWidth: 400,
    borderWidth: 1,
    borderColor: theme.border,
  },
  calendarTitle: {
    color: theme.text,
    fontSize: 20,
    fontWeight: "900",
  },
  streakContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(8,253,142,0.1)',
    padding: 12,
    borderRadius: 12,
    marginBottom: 20,
  },
  streakText: {
    color: theme.neon,
    fontWeight: '700',
    fontSize: 16,
    marginLeft: 8,
  },
  calendarHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 10,
  },
  calendarDayHeader: {
    color: theme.muted,
    fontWeight: '700',
    width: 32,
    textAlign: 'center',
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
  },
  calendarCell: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
    borderRadius: 18,
  },
  calendarCellWorkedOut: {
    backgroundColor: 'rgba(8,253,142,0.2)',
    borderWidth: 1,
    borderColor: theme.neon,
  },
  calendarCellText: {
    color: theme.text,
    fontWeight: '500',
  },
  calendarCellTextWorkedOut: {
    color: theme.neon,
    fontWeight: '800',
  },
  calendarCellTextToday: {
    color: '#fff',
    textDecorationLine: 'underline',
  },

  /* -- Shared -- */
  page: {
    flexGrow: 1,
    backgroundColor: theme.background,
    padding: 20,
    gap: 14,
  },
  scrollContent: {
    paddingBottom: 110, // clears the floating tab bar
    gap: 8,
  },
  center: {
    justifyContent: "center",
    alignItems: "center",
  },

  /* -- Typography -- */
  eyebrow: {
    color: theme.neon,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 2,
  },
  hero: {
    color: theme.text,
    fontSize: 32,
    fontWeight: "900",
  },
  neon: { color: theme.neon },
  title: {
    color: theme.text,
    fontSize: 24,
    fontWeight: "800",
  },
  muted: {
    color: theme.muted,
    fontSize: 13,
  },
  small: {
    color: theme.muted,
    fontSize: 11,
    textTransform: "uppercase",
  },
  cardTitle: {
    color: theme.text,
    fontWeight: "800",
    fontSize: 15,
  },

  /* -- Homepage header -- */
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: "center",
    justifyContent: "center",
  },

  /* -- Filter chips -- */
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: theme.surface,
  },
  filterChipText: {
    color: theme.text,
    fontSize: 13,
    fontWeight: "600",
  },

  /* -- Week strip -- */

  /* -- Week label -- */

  /* -- Today section -- */

  /* -- Rest day card -- */

  /* -- Stats row -- */
  statsRow: {
    flexDirection: "row",
    gap: 20,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  statItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  statText: {
    color: theme.text,
    fontSize: 13,
    fontWeight: "600",
  },

  /* -- Exercise card -- */
  exerciseCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 12,
    gap: 14,
    marginBottom: 8,
  },
  exerciseThumb: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.surfaceRaised,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  exerciseThumbImg: {
    width: 56,
    height: 56,
    borderRadius: 28,
  },
  exerciseInfo: {
    flex: 1,
    gap: 3,
  },
  exerciseName: {
    color: theme.text,
    fontSize: 15,
    fontWeight: "800",
  },
  exerciseMeta: {
    color: theme.muted,
    fontSize: 12,
    fontWeight: "500",
  },

  /* -- CTA Button -- */

  /* -- Shared pill -- */
  pill: {
    borderWidth: 1,
    borderColor: theme.border,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 99,
  },
  pillActive: {
    borderColor: theme.neon,
    backgroundColor: "#173d18",
  },
  pillText: {
    color: theme.muted,
    fontSize: 12,
    fontWeight: "700",
  },

  /* -- Library / Builder / Legacy -- */
  searchBar: {
    ...card,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
  },
  input: {
    flex: 1,
    color: theme.text,
    padding: 12,
  },
  libExercise: {
    ...card,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    marginBottom: 10,
  },
  dot: {
    height: 10,
    width: 10,
    borderRadius: 10,
  },
  nameInput: {
    ...card,
    color: theme.text,
    padding: 14,
    fontSize: 18,
    fontWeight: "800",
  },
  editRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  editBtn: {
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 7,
    padding: 5,
  },
  legacyButton: {
    backgroundColor: theme.neon,
    borderRadius: 14,
    padding: 16,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
    marginTop: 8,
  },
  legacyButtonText: {
    color: theme.background,
    fontWeight: "900",
  },

  /* -- Exercise detail (legacy stubs kept for other callers) -- */
  imageCard: {
    backgroundColor: theme.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.neon,
    overflow: "hidden",
    marginBottom: 4,
  },
  detailImage: {
    width: "100%",
    height: 260,
  },
  imagePlaceholder: {
    height: 220,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  stepRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  stepNum: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#173d18",
    borderWidth: 1,
    borderColor: theme.neon,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  stepNumText: {
    color: theme.neon,
    fontWeight: "900",
    fontSize: 13,
  },
  step: {
    color: theme.text,
    lineHeight: 23,
    fontSize: 15,
    flex: 1,
  },

  /* -- Modal / Dropdown -- */
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-start",
    alignItems: "flex-start",
    paddingTop: 80,
    paddingLeft: 20,
  },
  dropdownMenu: {
    backgroundColor: theme.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    width: 200,
    padding: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
  },
  dropdownTitle: {
    color: theme.muted,
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 1,
    padding: 8,
  },
  dropdownItem: {
    padding: 12,
    borderRadius: 10,
    marginBottom: 4,
  },
  dropdownItemActive: {
    backgroundColor: "rgba(8, 253, 142, 0.1)",
  },
  dropdownItemText: {
    color: theme.text,
    fontSize: 15,
    fontWeight: "600",
  },
  dropdownItemTextActive: {
    color: theme.neon,
  },
  dropdownAddBtn: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.05)",
    marginTop: 4,
  },
  dropdownAddText: {
    color: theme.neon,
    fontSize: 15,
    fontWeight: "700",
  },

  /* -- Live Screen Redesign -- */

  /* -- Discover Workouts -- */
  discoverPage: {
    flex: 1,
    backgroundColor: theme.background,
  },
});

/* ================================================================
 *  EXERCISE DETAIL — dedicated styles
 * ================================================================ */
const detailStyles = StyleSheet.create({

  /* Not-found state */
  notFound: {
    flex: 1,
    backgroundColor: theme.background,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  notFoundText: {
    color: theme.muted,
    fontSize: 18,
    fontWeight: "700",
  },

  /* Locked workout: "Watch an ad to unlock" */
  unlockAdWrap: {
    alignItems: "center",
    gap: 8,
    marginTop: 8,
    paddingHorizontal: 24,
  },
  unlockAdBtn: {
    backgroundColor: theme.neon,
    minHeight: 52,
    borderRadius: 16,
    paddingHorizontal: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  unlockAdBtnText: {
    color: theme.background,
    fontSize: 15,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  unlockAdNote: {
    color: theme.muted,
    fontSize: 13,
    textAlign: "center",
  },

  /* Header */

  /* Scroll body */

  /* Title */

  /* Meta */

  /* GIF / image card */

  /* Equipment pills */

  /* HOW TO header */

  /* Steps */

  /* CTA */
});

/* ================================================================
 *  BUILDER SCREEN — Exercise Library styles
 * ================================================================ */
const exStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgApp },
  listContent: { paddingHorizontal: spacing.xl, paddingBottom: 120, gap: spacing.md },
  headerBlock: { gap: spacing.md, paddingBottom: spacing.xs },
  legend: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  legendItem: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  empty: { alignItems: "center", gap: spacing.sm, paddingTop: spacing["3xl"] },
  card: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.bgSurface,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  thumb: {
    width: 84,
    height: 84,
    borderRadius: radius.md,
    backgroundColor: colors.bgInset,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  thumbImg: { width: 84, height: 84 },
  cardBody: { flex: 1, gap: spacing.sm },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    height: 28,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.bgInset,
  },
  tagDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  diffCircle: {
    width: 52,
    height: 52,
    borderRadius: radius.full,
    backgroundColor: colors.bgInset,
    alignItems: "center",
    justifyContent: "center",
  },

  detailContent: { paddingHorizontal: spacing.xl, gap: spacing["2xl"] },
  cover: {
    height: 220,
    borderRadius: radius.lg,
    backgroundColor: colors.bgSurface,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  coverImg: { width: "100%", height: "100%" },
  diffCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.bgSurface,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  diffIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.bgInset,
    alignItems: "center",
    justifyContent: "center",
  },
  wrapRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  equipTag: {
    height: 36,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.sm,
    backgroundColor: colors.bgSurface,
    justifyContent: "center",
  },
  muscleTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    height: 36,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.sm,
  },
  howHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  steps: { backgroundColor: colors.bgSurface, borderRadius: radius.lg, padding: spacing.xl, gap: spacing.lg },
  stepRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.lg },
  stepNum: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
});
