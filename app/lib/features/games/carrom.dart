import 'dart:math';

/// The steps of `server/src/games/carrom.ts`, to show a shot as the server worked it out. The server's result always counts.
typedef Coin = ({double x, double y, String kind});

const carromBoard = 1000.0, coinSize = 20.0, strikerSize = 28.0, carromLine = 150.0, carromPocket = 26.0;

class _Disc {
  _Disc(this.x, this.y, this.kind, this.r, this.m);
  double x, y, vx = 0, vy = 0;
  final double r, m;
  final String kind;
  bool on = true;
  bool get still => vx == 0 && vy == 0;
}

double _length(double x, double y) => sqrt(x * x + y * y);
bool _pocketed(double x, double y) => _length(min(x, carromBoard - x) - carromPocket, min(y, carromBoard - y) - carromPocket) < 40;

/// Every 60th of a second: where the coins and the striker ("s") are. Also the coins at the end, and what fell into the pockets.
({List<List<Coin>> frames, List<Coin> coins, List<String> pocketed}) slide(List<Coin> coins, double x, double y, double dx, double dy, int power) {
  const step = 1 / 240, drag = 900.0, wall = .75, bounce = .94;
  final v = 2600 * power / 100, discs = [_Disc(x, y, 's', strikerSize, 2.2)..vx = dx * v..vy = dy * v, for (final c in coins) _Disc(c.x, c.y, c.kind, coinSize, 1)];
  final frames = <List<Coin>>[], pocketed = <String>[];
  List<Coin> now() => [for (final d in discs) if (d.on) (x: d.x, y: d.y, kind: d.kind)];
  for (var n = 0; n < 1500 && discs.any((d) => d.on && !d.still); n++) {
    if (n % 4 == 0) frames.add(now());
    for (final d in discs) {
      if (!d.on || d.still) continue;
      d..x += d.vx * step..y += d.vy * step;
      if (_pocketed(d.x, d.y)) {
        d.on = false;
        pocketed.add(d.kind);
        continue;
      }
      if (d.x < d.r) {
        d..x = d.r..vx = -d.vx * wall;
      } else if (d.x > carromBoard - d.r) {
        d..x = carromBoard - d.r..vx = -d.vx * wall;
      }
      if (d.y < d.r) {
        d..y = d.r..vy = -d.vy * wall;
      } else if (d.y > carromBoard - d.r) {
        d..y = carromBoard - d.r..vy = -d.vy * wall;
      }
      final speed = _length(d.vx, d.vy), slower = max(0.0, speed - drag * step);
      d..vx *= slower / speed..vy *= slower / speed;
      if (slower == 0) d..vx = 0..vy = 0;
    }
    for (var i = 0; i < discs.length; i++) {
      for (var j = i + 1; j < discs.length; j++) {
        final a = discs[i], b = discs[j];
        if (!a.on || !b.on) continue;
        final nx = b.x - a.x, ny = b.y - a.y, d2 = nx * nx + ny * ny, reach = a.r + b.r;
        if (d2 >= reach * reach || d2 == 0) continue;
        final d = sqrt(d2), ux = nx / d, uy = ny / d, all = a.m + b.m, over = reach - d;
        a..x -= ux * over * b.m / all..y -= uy * over * b.m / all;
        b..x += ux * over * a.m / all..y += uy * over * a.m / all;
        final meet = (a.vx - b.vx) * ux + (a.vy - b.vy) * uy;
        if (meet <= 0) continue;
        final push = (1 + bounce) * meet / all;
        a..vx -= push * b.m * ux..vy -= push * b.m * uy;
        b..vx += push * a.m * ux..vy += push * a.m * uy;
      }
    }
  }
  return (frames: frames, coins: [for (final d in discs.skip(1)) if (d.on) (x: d.x.roundToDouble(), y: d.y.roundToDouble(), kind: d.kind)], pocketed: pocketed);
}

/// A shot by the player on [seat]: the place on the own line, the angle in tenths of a degree, and the strength.
({List<List<Coin>> frames, List<Coin> coins, List<String> pocketed}) shoot(List<Coin> coins, int seat, int x, int angle, int power) {
  final a = angle * pi / 1800, d = seat == 0 ? 1.0 : -1.0;
  return slide(coins, seat == 0 ? x.toDouble() : carromBoard - x, seat == 0 ? carromBoard - carromLine : carromLine, cos(a) * d, -sin(a) * d, power);
}

/// The board as the player on [seat] sees it.
List<Coin> turned(List<Coin> coins, int seat) => seat == 0 ? coins : [for (final c in coins) (x: carromBoard - c.x, y: carromBoard - c.y, kind: c.kind)];
bool canPlace(List<Coin> mine, int x) => mine.every((c) => _length(c.x - x, c.y - (carromBoard - carromLine)) >= coinSize + strikerSize);
