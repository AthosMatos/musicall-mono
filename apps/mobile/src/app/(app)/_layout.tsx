import BottomTabs from "@/components/layout/bottom-tabs";
import { DefaultStack } from "@/components/utility/defaultStack";
import { colors } from "@/theme";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Every screen starts below the status bar here, so none adds its own top inset. */
function Layout() {
  const { top } = useSafeAreaInsets();
  return <>
    <View style={{ height: top, backgroundColor: colors.bg }} />
    <DefaultStack />
    <BottomTabs />
  </>

}

export default Layout;
