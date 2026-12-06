// Онбординг ще раз — з налаштувань («How to use Mintbinder»).
import { router } from "expo-router";

import { Onboarding } from "../src/Onboarding";

export default function OnboardingScreen() {
  return <Onboarding onDone={(scan) => (scan ? router.replace("/scan") : router.canGoBack() ? router.back() : router.replace("/"))} />;
}
