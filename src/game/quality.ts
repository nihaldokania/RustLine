/**
 * Automatic quality: lowers the resolution when frames are slow and brings it back when there is room.
 * Knows nothing about rendering, so it can be tested on its own.
 */
export class AutoQuality {
  /** Share of the level's full resolution, 0.6 to 1. */
  scale = 1;
  private time = 0;
  private frames = 0;
  private trend = 0;
  /** Seconds to ignore after a start or a change, while shaders compile. */
  private settling = 1;
  private mayClimb = true;

  constructor(public level = 'medium') {}

  /** Report how long a frame took, in seconds. Returns true when level or scale changed. */
  sample(seconds: number): boolean {
    // Browsers run hidden or covered pages about once a second. That says nothing about the computer.
    if (seconds <= 0 || seconds > 0.7) return false;
    if (this.settling > 0) {
      this.settling -= seconds;
      return false;
    }
    this.time += seconds;
    this.frames++;
    if (this.time < 1) return false;
    const fps = this.frames / this.time;
    this.time = this.frames = 0;
    this.trend = fps < 54 ? this.trend + 1 : fps > 58 ? this.trend - 0.34 : 0;
    if (this.trend >= 2) return this.lower();
    if (this.trend <= -4) return this.raise();
    return false;
  }

  private lower(): boolean {
    if (this.scale > 0.6) this.scale = Math.max(0.6, this.scale * 0.84);
    else if (this.level !== 'low') {
      this.level = 'low';
      this.scale = 0.9;
    } else return this.changed(false);
    return this.changed(true);
  }

  private raise(): boolean {
    if (this.scale < 1) this.scale = Math.min(1, this.scale * 1.1);
    else if (this.level === 'low' && this.mayClimb) {
      // Try the better level once. If it is too slow it drops back and stays there.
      this.level = 'medium';
      this.scale = 0.8;
      this.mayClimb = false;
    } else return this.changed(false);
    return this.changed(true);
  }

  private changed(yes: boolean): boolean {
    this.trend = 0;
    if (yes) this.settling = 0.5;
    return yes;
  }
}
