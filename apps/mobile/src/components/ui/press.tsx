/**
 * A Pressable whose `style` / `children` may be functions of the pressed state.
 *
 * NativeWind's Pressable wrapper drops the `style={({ pressed }) => …}` form, so
 * buttons written that way lose their background and border entirely. This
 * tracks the pressed state itself and hands NativeWind a plain style.
 */
import { type ReactNode, useState } from "react";
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";

type PressState = { pressed: boolean };

export type PressProps = Omit<PressableProps, "style" | "children"> & {
  style?: StyleProp<ViewStyle> | ((state: PressState) => StyleProp<ViewStyle>);
  children?: ReactNode | ((state: PressState) => ReactNode);
};

export function Press({ style, children, onPressIn, onPressOut, ...rest }: PressProps) {
  const [pressed, setPressed] = useState(false);
  const state = { pressed };
  return (
    <Pressable
      {...rest}
      onPressIn={(e) => {
        setPressed(true);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        setPressed(false);
        onPressOut?.(e);
      }}
      style={typeof style === "function" ? style(state) : style}
    >
      {typeof children === "function" ? children(state) : children}
    </Pressable>
  );
}
