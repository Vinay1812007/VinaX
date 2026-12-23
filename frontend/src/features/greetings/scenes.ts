import { makerAge, type Occasion } from './occasions';
import { birthdayScene } from './scene/birthday';
import { christmasScene } from './scene/christmas';
import type { Scene } from './scene/engine';
import { newYearScene } from './scene/newYear';

/** The day's 3D scene. `tall`: the New Year's digits stand in two rows. */
export function sceneFor(o: Occasion, tall: boolean): Scene {
  if (o.id === 'christmas') return christmasScene();
  if (o.id === 'new-year') return newYearScene(o.year, tall);
  return birthdayScene(makerAge(o.year));
}
