// File tự sinh bởi scripts/scan-clips.mjs. Đừng sửa tay.
import type { Rect } from "./timeline";

export const CLIPS: Record<string, string> = {
  "1-1": "clips/1-1.mp4",
  "1-2": "clips/1-2.mp4",
  "2-1": "clips/2-1.mp4",
  "2-2": "clips/2-2.mp4",
  "2-3": "clips/2-3.mp4",
  "2-4": "clips/2-4.mp4",
  "2-5": "clips/2-5.mp4",
  "2-6": "clips/2-6.mp4",
  "2-7": "clips/2-7.mp4",
  "2-8": "clips/2-8.mp4",
  "2-9": "clips/2-9.mp4",
  "3-1": "clips/3-1.mp4",
  "3-2.con": "clips/3-2.con.mp4",
  "3-2.me": "clips/3-2.me.mp4",
  "3-3.con": "clips/3-3.con.mp4",
  "3-3.me": "clips/3-3.me.mp4",
  "3-4.con": "clips/3-4.con.mp4",
  "3-4.me": "clips/3-4.me.mp4",
  "4-1": "clips/4-1.mp4",
  "4-2": "clips/4-2.mp4",
  "4-3.con": "clips/4-3.con.mp4",
  "4-3.me": "clips/4-3.me.mp4",
  "4-4.con": "clips/4-4.con.mp4",
  "4-4.me": "clips/4-4.me.mp4",
  "5-1": "clips/5-1.mp4",
  "5-2.con": "clips/5-2.con.mp4",
  "5-2.me": "clips/5-2.me.mp4",
  "5-3.con": "clips/5-3.con.mp4",
  "5-3.me": "clips/5-3.me.mp4",
  "6-1": "clips/6-1.mp4"
};

export const CLIP_FX: Record<string, { rects?: Record<string, Rect>; ff?: [number, number][]; marks?: unknown }> = {
  "1-1": {
    "rects": {
      "rhythm": [
        24,
        145,
        342,
        105
      ]
    }
  },
  "1-2": {
    "rects": {
      "approved": [
        16,
        598,
        358,
        62
      ]
    }
  },
  "2-1": {
    "rects": {
      "split": [
        16,
        601,
        358,
        86
      ]
    }
  },
  "2-2": {
    "rects": {
      "donut": [
        16,
        246,
        358,
        486
      ],
      "fund": [
        33,
        657,
        97,
        24
      ]
    }
  },
  "2-3": {
    "rects": {
      "qr": [
        37,
        671,
        316,
        56
      ]
    }
  },
  "2-4": {
    "rects": {
      "refill": [
        18,
        440,
        342,
        285
      ]
    }
  },
  "2-5": {
    "rects": {
      "rent": [
        37,
        548,
        316,
        145
      ],
      "income": [
        37,
        548,
        316,
        96
      ]
    }
  },
  "2-6": {
    "rects": {
      "cycle": [
        37,
        291,
        316,
        100
      ],
      "sale": [
        33,
        197,
        324,
        98
      ]
    }
  },
  "2-7": {
    "rects": {
      "log": [
        37,
        563,
        316,
        148
      ]
    }
  },
  "2-8": {
    "rects": {
      "gather": [
        37,
        230,
        316,
        340
      ]
    }
  },
  "2-9": {
    "rects": {
      "check": [
        56,
        246,
        304,
        216
      ]
    }
  },
  "3-1": {
    "rects": {}
  },
  "3-2.con": {
    "rects": {}
  },
  "3-2.me": {
    "rects": {}
  },
  "3-3.con": {
    "rects": {}
  },
  "3-3.me": {
    "rects": {}
  },
  "3-4.con": {
    "rects": {}
  },
  "3-4.me": {
    "rects": {}
  },
  "4-1": {
    "rects": {}
  },
  "4-2": {
    "rects": {}
  },
  "4-3.con": {
    "rects": {}
  },
  "4-3.me": {
    "rects": {}
  },
  "4-4.con": {
    "rects": {}
  },
  "4-4.me": {
    "rects": {}
  },
  "5-1": {
    "rects": {}
  },
  "5-2.con": {
    "rects": {}
  },
  "5-2.me": {
    "rects": {}
  },
  "5-3.con": {
    "rects": {}
  },
  "5-3.me": {
    "rects": {}
  },
  "6-1": {
    "rects": {}
  }
};
