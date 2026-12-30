/* BNT（波士顿命名测验）公共数据与小工具，供患者端、评分端、复核端三页共用。
   题项来源：docs/week1/field-dictionary-t010.csv（BNT 121 字段：30 题 × 4 字段 + bnt.total_score）
   题卡来源：docs/week1/resource-index-t010.csv（BNT 30 张命名图卡 bnt.card_02–bnt.card_60，SRC-02 p1–30）
   量配置来源：resources/scales/bnt-v1.json（scaleCode BNT / version 1 / ruleVersion ad-course-bnt-v1）
   说明：题卡原图属于原始 PDF 材料，本原型以“占位题卡 + 来源定位”展示，不复制原图；
        接入时按 card.source / card.page 绑定脱敏题图。所有演示数据均为虚构。 */
(function () {
  'use strict';

  var ITEMS = [
  {
    "no": 2,
    "itemId": "item_02",
    "originalNo": "2",
    "name": "树",
    "page": 16,
    "location": "H5 2 第一「回答」列",
    "hint": "植物",
    "recognition": [
      {
        "label": "桃花",
        "mark": "*"
      },
      {
        "label": "树",
        "mark": "="
      },
      {
        "label": "烟花",
        "mark": "+"
      }
    ],
    "card": {
      "id": "bnt.card_02",
      "name": "命名图·树",
      "page": 1,
      "source": "SRC-02",
      "position": "2",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_02.initial_answer",
      "cue": "bnt.item_02.cue_attempts",
      "recognition": "bnt.item_02.recognition_answer",
      "judgement": "bnt.item_02.judgement"
    }
  },
  {
    "no": 3,
    "itemId": "item_03",
    "originalNo": "3",
    "name": "笔",
    "page": 16,
    "location": "H5 3 第一「回答」列",
    "hint": "用来书写",
    "recognition": [
      {
        "label": "吸管",
        "mark": "+"
      },
      {
        "label": "原珠笔",
        "mark": "*"
      },
      {
        "label": "笔",
        "mark": "="
      }
    ],
    "card": {
      "id": "bnt.card_03",
      "name": "命名图·笔",
      "page": 2,
      "source": "SRC-02",
      "position": "3",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_03.initial_answer",
      "cue": "bnt.item_03.cue_attempts",
      "recognition": "bnt.item_03.recognition_answer",
      "judgement": "bnt.item_03.judgement"
    }
  },
  {
    "no": 6,
    "itemId": "item_06",
    "originalNo": "6",
    "name": "剪刀",
    "page": 16,
    "location": "H5 6 第一「回答」列",
    "hint": "工具",
    "recognition": [
      {
        "label": "剪刀",
        "mark": "="
      },
      {
        "label": "钳",
        "mark": "*"
      },
      {
        "label": "匙羮",
        "mark": "+"
      }
    ],
    "card": {
      "id": "bnt.card_06",
      "name": "命名图·剪刀",
      "page": 3,
      "source": "SRC-02",
      "position": "6",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_06.initial_answer",
      "cue": "bnt.item_06.cue_attempts",
      "recognition": "bnt.item_06.recognition_answer",
      "judgement": "bnt.item_06.judgement"
    }
  },
  {
    "no": 8,
    "itemId": "item_08",
    "originalNo": "8",
    "name": "花",
    "page": 16,
    "location": "H5 8 第一「回答」列",
    "hint": "植物",
    "recognition": [
      {
        "label": "蔬菜",
        "mark": "*"
      },
      {
        "label": "草帽",
        "mark": "+"
      },
      {
        "label": "花",
        "mark": "="
      }
    ],
    "card": {
      "id": "bnt.card_08",
      "name": "命名图·花",
      "page": 4,
      "source": "SRC-02",
      "position": "8",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_08.initial_answer",
      "cue": "bnt.item_08.cue_attempts",
      "recognition": "bnt.item_08.recognition_answer",
      "judgement": "bnt.item_08.judgement"
    }
  },
  {
    "no": 9,
    "itemId": "item_09",
    "originalNo": "9",
    "name": "锯子",
    "page": 16,
    "location": "H5 9 第一「回答」列",
    "hint": "木工器材",
    "recognition": [
      {
        "label": "机关枪",
        "mark": "+"
      },
      {
        "label": "锯子",
        "mark": "="
      },
      {
        "label": "刀",
        "mark": "*"
      }
    ],
    "card": {
      "id": "bnt.card_09",
      "name": "命名图·锯子",
      "page": 5,
      "source": "SRC-02",
      "position": "9",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_09.initial_answer",
      "cue": "bnt.item_09.cue_attempts",
      "recognition": "bnt.item_09.recognition_answer",
      "judgement": "bnt.item_09.judgement"
    }
  },
  {
    "no": 12,
    "itemId": "item_12",
    "originalNo": "12",
    "name": "扫把",
    "page": 16,
    "location": "H5 12 第一「回答」列",
    "hint": "用来清洁",
    "recognition": [
      {
        "label": "拖布",
        "mark": "*"
      },
      {
        "label": "毛笔",
        "mark": "+"
      },
      {
        "label": "扫把",
        "mark": "="
      }
    ],
    "card": {
      "id": "bnt.card_12",
      "name": "命名图·扫把",
      "page": 6,
      "source": "SRC-02",
      "position": "12",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_12.initial_answer",
      "cue": "bnt.item_12.cue_attempts",
      "recognition": "bnt.item_12.recognition_answer",
      "judgement": "bnt.item_12.judgement"
    }
  },
  {
    "no": 14,
    "itemId": "item_14",
    "originalNo": "*14",
    "name": "冬菇",
    "page": 16,
    "location": "H5 *14 第一「回答」列",
    "hint": "食物",
    "recognition": [
      {
        "label": "冬菇",
        "mark": "="
      },
      {
        "label": "花菜",
        "mark": "*"
      },
      {
        "label": "雨伞",
        "mark": "+"
      }
    ],
    "card": {
      "id": "bnt.card_14",
      "name": "命名图·冬菇",
      "page": 7,
      "source": "SRC-02",
      "position": "14",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_14.initial_answer",
      "cue": "bnt.item_14.cue_attempts",
      "recognition": "bnt.item_14.recognition_answer",
      "judgement": "bnt.item_14.judgement"
    }
  },
  {
    "no": 15,
    "itemId": "item_15",
    "originalNo": "15",
    "name": "衣架",
    "page": 16,
    "location": "H5 15 第一「回答」列",
    "hint": "衣柜内有",
    "recognition": [
      {
        "label": "屋顶",
        "mark": "+"
      },
      {
        "label": "衣架",
        "mark": "="
      },
      {
        "label": "勾",
        "mark": "*"
      }
    ],
    "card": {
      "id": "bnt.card_15",
      "name": "命名图·衣架",
      "page": 8,
      "source": "SRC-02",
      "position": "15",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_15.initial_answer",
      "cue": "bnt.item_15.cue_attempts",
      "recognition": "bnt.item_15.recognition_answer",
      "judgement": "bnt.item_15.judgement"
    }
  },
  {
    "no": 16,
    "itemId": "item_16",
    "originalNo": "16",
    "name": "轮椅",
    "page": 16,
    "location": "H5 16 第一「回答」列",
    "hint": "病人用",
    "recognition": [
      {
        "label": "大班椅",
        "mark": "+"
      },
      {
        "label": "手推车",
        "mark": "*"
      },
      {
        "label": "轮椅",
        "mark": "="
      }
    ],
    "card": {
      "id": "bnt.card_16",
      "name": "命名图·轮椅",
      "page": 9,
      "source": "SRC-02",
      "position": "16",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_16.initial_answer",
      "cue": "bnt.item_16.cue_attempts",
      "recognition": "bnt.item_16.recognition_answer",
      "judgement": "bnt.item_16.judgement"
    }
  },
  {
    "no": 17,
    "itemId": "item_17",
    "originalNo": "17",
    "name": "骆驼",
    "page": 16,
    "location": "H5 17 第一「回答」列",
    "hint": "动物",
    "recognition": [
      {
        "label": "骆驼",
        "mark": "="
      },
      {
        "label": "山",
        "mark": "+"
      },
      {
        "label": "牛",
        "mark": "*"
      }
    ],
    "card": {
      "id": "bnt.card_17",
      "name": "命名图·骆驼",
      "page": 10,
      "source": "SRC-02",
      "position": "17",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_17.initial_answer",
      "cue": "bnt.item_17.cue_attempts",
      "recognition": "bnt.item_17.recognition_answer",
      "judgement": "bnt.item_17.judgement"
    }
  },
  {
    "no": 21,
    "itemId": "item_21",
    "originalNo": "21",
    "name": "羽毛球拍",
    "page": 16,
    "location": "H5 21 第一「回答」列",
    "hint": "运动用品",
    "recognition": [
      {
        "label": "乒乓球拍",
        "mark": "*"
      },
      {
        "label": "羽毛球拍",
        "mark": "="
      },
      {
        "label": "镜子",
        "mark": "+"
      }
    ],
    "card": {
      "id": "bnt.card_21",
      "name": "命名图·羽毛球拍",
      "page": 11,
      "source": "SRC-02",
      "position": "21",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_21.initial_answer",
      "cue": "bnt.item_21.cue_attempts",
      "recognition": "bnt.item_21.recognition_answer",
      "judgement": "bnt.item_21.judgement"
    }
  },
  {
    "no": 22,
    "itemId": "item_22",
    "originalNo": "22",
    "name": "蜗牛",
    "page": 16,
    "location": "H5 22 第一「回答」列",
    "hint": "动物",
    "recognition": [
      {
        "label": "蜗牛",
        "mark": "="
      },
      {
        "label": "鱿鱼",
        "mark": "+"
      },
      {
        "label": "蚬 xian",
        "mark": "*"
      }
    ],
    "card": {
      "id": "bnt.card_22",
      "name": "命名图·蜗牛",
      "page": 12,
      "source": "SRC-02",
      "position": "22",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_22.initial_answer",
      "cue": "bnt.item_22.cue_attempts",
      "recognition": "bnt.item_22.recognition_answer",
      "judgement": "bnt.item_22.judgement"
    }
  },
  {
    "no": 24,
    "itemId": "item_24",
    "originalNo": "24",
    "name": "海马",
    "page": 16,
    "location": "H5 24 第一「回答」列",
    "hint": "海洋生物",
    "recognition": [
      {
        "label": "勾",
        "mark": "+"
      },
      {
        "label": "鲍鱼",
        "mark": "*"
      },
      {
        "label": "海马",
        "mark": "="
      }
    ],
    "card": {
      "id": "bnt.card_24",
      "name": "命名图·海马",
      "page": 13,
      "source": "SRC-02",
      "position": "24",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_24.initial_answer",
      "cue": "bnt.item_24.cue_attempts",
      "recognition": "bnt.item_24.recognition_answer",
      "judgement": "bnt.item_24.judgement"
    }
  },
  {
    "no": 25,
    "itemId": "item_25",
    "originalNo": "25",
    "name": "飞标",
    "page": 16,
    "location": "H5 25 第一「回答」列",
    "hint": "用来投掷",
    "recognition": [
      {
        "label": "标靶",
        "mark": "*"
      },
      {
        "label": "飞标",
        "mark": "="
      },
      {
        "label": "火箭",
        "mark": "+"
      }
    ],
    "card": {
      "id": "bnt.card_25",
      "name": "命名图·飞标",
      "page": 14,
      "source": "SRC-02",
      "position": "25",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_25.initial_answer",
      "cue": "bnt.item_25.cue_attempts",
      "recognition": "bnt.item_25.recognition_answer",
      "judgement": "bnt.item_25.judgement"
    }
  },
  {
    "no": 30,
    "itemId": "item_30",
    "originalNo": "30",
    "name": "口琴",
    "page": 16,
    "location": "H5 30 第一「回答」列",
    "hint": "乐器",
    "recognition": [
      {
        "label": "口琴",
        "mark": "="
      },
      {
        "label": "冷气机",
        "mark": "+"
      },
      {
        "label": "笛子",
        "mark": "*"
      }
    ],
    "card": {
      "id": "bnt.card_30",
      "name": "命名图·口琴",
      "page": 15,
      "source": "SRC-02",
      "position": "30",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_30.initial_answer",
      "cue": "bnt.item_30.cue_attempts",
      "recognition": "bnt.item_30.recognition_answer",
      "judgement": "bnt.item_30.judgement"
    }
  },
  {
    "no": 31,
    "itemId": "item_31",
    "originalNo": "31",
    "name": "犀牛",
    "page": 16,
    "location": "H5 31 第一「回答」列",
    "hint": "动物",
    "recognition": [
      {
        "label": "罐头刀",
        "mark": "+"
      },
      {
        "label": "河马",
        "mark": "*"
      },
      {
        "label": "犀牛",
        "mark": "="
      }
    ],
    "card": {
      "id": "bnt.card_31",
      "name": "命名图·犀牛",
      "page": 16,
      "source": "SRC-02",
      "position": "31",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_31.initial_answer",
      "cue": "bnt.item_31.cue_attempts",
      "recognition": "bnt.item_31.recognition_answer",
      "judgement": "bnt.item_31.judgement"
    }
  },
  {
    "no": 33,
    "itemId": "item_33",
    "originalNo": "33",
    "name": "冰屋",
    "page": 17,
    "location": "H5 33 第一「回答」列",
    "hint": "用来居住",
    "recognition": [
      {
        "label": "冰屋",
        "mark": "="
      },
      {
        "label": "草房",
        "mark": "+"
      },
      {
        "label": "坟墓",
        "mark": "*"
      }
    ],
    "card": {
      "id": "bnt.card_33",
      "name": "命名图·冰屋",
      "page": 17,
      "source": "SRC-02",
      "position": "33",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_33.initial_answer",
      "cue": "bnt.item_33.cue_attempts",
      "recognition": "bnt.item_33.recognition_answer",
      "judgement": "bnt.item_33.judgement"
    }
  },
  {
    "no": 36,
    "itemId": "item_36",
    "originalNo": "36",
    "name": "仙人掌",
    "page": 17,
    "location": "H5 36 第一「回答」列",
    "hint": "植物",
    "recognition": [
      {
        "label": "铁树",
        "mark": "*"
      },
      {
        "label": "仙人掌",
        "mark": "="
      },
      {
        "label": "叉",
        "mark": "+"
      }
    ],
    "card": {
      "id": "bnt.card_36",
      "name": "命名图·仙人掌",
      "page": 18,
      "source": "SRC-02",
      "position": "36",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_36.initial_answer",
      "cue": "bnt.item_36.cue_attempts",
      "recognition": "bnt.item_36.recognition_answer",
      "judgement": "bnt.item_36.judgement"
    }
  },
  {
    "no": 37,
    "itemId": "item_37",
    "originalNo": "37",
    "name": "扶手电梯",
    "page": 17,
    "location": "H5 37 第一「回答」列",
    "hint": "上下用",
    "recognition": [
      {
        "label": "切片面包",
        "mark": "+"
      },
      {
        "label": "滑梯",
        "mark": "*"
      },
      {
        "label": "扶手电梯",
        "mark": "="
      }
    ],
    "card": {
      "id": "bnt.card_37",
      "name": "命名图·扶手电梯",
      "page": 19,
      "source": "SRC-02",
      "position": "37",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_37.initial_answer",
      "cue": "bnt.item_37.cue_attempts",
      "recognition": "bnt.item_37.recognition_answer",
      "judgement": "bnt.item_37.judgement"
    }
  },
  {
    "no": 38,
    "itemId": "item_38",
    "originalNo": "38",
    "name": "竖琴",
    "page": 17,
    "location": "H5 38 第一「回答」列",
    "hint": "乐器",
    "recognition": [
      {
        "label": "竖琴",
        "mark": "="
      },
      {
        "label": "落地灯",
        "mark": "+"
      },
      {
        "label": "钢琴",
        "mark": "*"
      }
    ],
    "card": {
      "id": "bnt.card_38",
      "name": "命名图·竖琴",
      "page": 20,
      "source": "SRC-02",
      "position": "38",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_38.initial_answer",
      "cue": "bnt.item_38.cue_attempts",
      "recognition": "bnt.item_38.recognition_answer",
      "judgement": "bnt.item_38.judgement"
    }
  },
  {
    "no": 42,
    "itemId": "item_42",
    "originalNo": "42",
    "name": "听诊器",
    "page": 17,
    "location": "H5 42 第一「回答」列",
    "hint": "医生用",
    "recognition": [
      {
        "label": "耳筒",
        "mark": "*"
      },
      {
        "label": "听诊器",
        "mark": "="
      },
      {
        "label": "血压计",
        "mark": "+"
      }
    ],
    "card": {
      "id": "bnt.card_42",
      "name": "命名图·听诊器",
      "page": 21,
      "source": "SRC-02",
      "position": "42",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_42.initial_answer",
      "cue": "bnt.item_42.cue_attempts",
      "recognition": "bnt.item_42.recognition_answer",
      "judgement": "bnt.item_42.judgement"
    }
  },
  {
    "no": 43,
    "itemId": "item_43",
    "originalNo": "43",
    "name": "金字塔",
    "page": 17,
    "location": "H5 43 第一「回答」列",
    "hint": "在埃及找到",
    "recognition": [
      {
        "label": "粽子",
        "mark": "+"
      },
      {
        "label": "狮身人面像",
        "mark": "*"
      },
      {
        "label": "金字塔",
        "mark": "="
      }
    ],
    "card": {
      "id": "bnt.card_43",
      "name": "命名图·金字塔",
      "page": 22,
      "source": "SRC-02",
      "position": "43",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_43.initial_answer",
      "cue": "bnt.item_43.cue_attempts",
      "recognition": "bnt.item_43.recognition_answer",
      "judgement": "bnt.item_43.judgement"
    }
  },
  {
    "no": 46,
    "itemId": "item_46",
    "originalNo": "46",
    "name": "漏斗",
    "page": 17,
    "location": "H5 46 第一「回答」列",
    "hint": "倒水",
    "recognition": [
      {
        "label": "漏斗",
        "mark": "="
      },
      {
        "label": "雪糕筒",
        "mark": "+"
      },
      {
        "label": "泵",
        "mark": "*"
      }
    ],
    "card": {
      "id": "bnt.card_46",
      "name": "命名图·漏斗",
      "page": 23,
      "source": "SRC-02",
      "position": "46",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_46.initial_answer",
      "cue": "bnt.item_46.cue_attempts",
      "recognition": "bnt.item_46.recognition_answer",
      "judgement": "bnt.item_46.judgement"
    }
  },
  {
    "no": 47,
    "itemId": "item_47",
    "originalNo": "47",
    "name": "手风琴",
    "page": 17,
    "location": "H5 47 第一「回答」列",
    "hint": "乐器",
    "recognition": [
      {
        "label": "口琴",
        "mark": "*"
      },
      {
        "label": "手风琴",
        "mark": "="
      },
      {
        "label": "百叶窗",
        "mark": "+"
      }
    ],
    "card": {
      "id": "bnt.card_47",
      "name": "命名图·手风琴",
      "page": 24,
      "source": "SRC-02",
      "position": "47",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_47.initial_answer",
      "cue": "bnt.item_47.cue_attempts",
      "recognition": "bnt.item_47.recognition_answer",
      "judgement": "bnt.item_47.judgement"
    }
  },
  {
    "no": 50,
    "itemId": "item_50",
    "originalNo": "50",
    "name": "圆规",
    "page": 17,
    "location": "H5 50 第一「回答」列",
    "hint": "绘画",
    "recognition": [
      {
        "label": "药棉钳",
        "mark": "+"
      },
      {
        "label": "尺子",
        "mark": "*"
      },
      {
        "label": "圆规",
        "mark": "="
      }
    ],
    "card": {
      "id": "bnt.card_50",
      "name": "命名图·圆规",
      "page": 25,
      "source": "SRC-02",
      "position": "50",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_50.initial_answer",
      "cue": "bnt.item_50.cue_attempts",
      "recognition": "bnt.item_50.recognition_answer",
      "judgement": "bnt.item_50.judgement"
    }
  },
  {
    "no": 52,
    "itemId": "item_52",
    "originalNo": "52",
    "name": "三脚架",
    "page": 17,
    "location": "H5 52 第一「回答」列",
    "hint": "摄影用",
    "recognition": [
      {
        "label": "三脚架",
        "mark": "="
      },
      {
        "label": "机械手臂",
        "mark": "+"
      },
      {
        "label": "画架",
        "mark": "*"
      }
    ],
    "card": {
      "id": "bnt.card_52",
      "name": "命名图·三脚架",
      "page": 26,
      "source": "SRC-02",
      "position": "52",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_52.initial_answer",
      "cue": "bnt.item_52.cue_attempts",
      "recognition": "bnt.item_52.recognition_answer",
      "judgement": "bnt.item_52.judgement"
    }
  },
  {
    "no": 54,
    "itemId": "item_54",
    "originalNo": "54",
    "name": "钳",
    "page": 17,
    "location": "H5 54 第一「回答」列",
    "hint": "用具",
    "recognition": [
      {
        "label": "锅铲",
        "mark": "*"
      },
      {
        "label": "钳",
        "mark": "="
      },
      {
        "label": "独木舟",
        "mark": "+"
      }
    ],
    "card": {
      "id": "bnt.card_54",
      "name": "命名图·钳",
      "page": 27,
      "source": "SRC-02",
      "position": "图内33；外标未见",
      "status": "待QA复核",
      "note": "按图像内容暂绑定，需 QA 复核"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_54.initial_answer",
      "cue": "bnt.item_54.cue_attempts",
      "recognition": "bnt.item_54.recognition_answer",
      "judgement": "bnt.item_54.judgement"
    }
  },
  {
    "no": 57,
    "itemId": "item_57",
    "originalNo": "57",
    "name": "花棚",
    "page": 17,
    "location": "H5 57 第一「回答」列",
    "hint": "公园有",
    "recognition": [
      {
        "label": "棚架",
        "mark": "="
      },
      {
        "label": "垃圾筒",
        "mark": "+"
      },
      {
        "label": "网",
        "mark": "*"
      }
    ],
    "card": {
      "id": "bnt.card_57",
      "name": "命名图·花棚",
      "page": 28,
      "source": "SRC-02",
      "position": "上54；图内34；下57",
      "status": "待QA复核",
      "note": "按图像内容暂绑定，需 QA 复核"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_57.initial_answer",
      "cue": "bnt.item_57.cue_attempts",
      "recognition": "bnt.item_57.recognition_answer",
      "judgement": "bnt.item_57.judgement"
    }
  },
  {
    "no": 59,
    "itemId": "item_59",
    "originalNo": "59",
    "name": "量角器",
    "page": 17,
    "location": "H5 59 第一「回答」列",
    "hint": "文具",
    "recognition": [
      {
        "label": "磅称",
        "mark": "+"
      },
      {
        "label": "三角尺",
        "mark": "*"
      },
      {
        "label": "量角器",
        "mark": "="
      }
    ],
    "card": {
      "id": "bnt.card_59",
      "name": "命名图·量角器",
      "page": 29,
      "source": "SRC-02",
      "position": "59",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_59.initial_answer",
      "cue": "bnt.item_59.cue_attempts",
      "recognition": "bnt.item_59.recognition_answer",
      "judgement": "bnt.item_59.judgement"
    }
  },
  {
    "no": 60,
    "itemId": "item_60",
    "originalNo": "60",
    "name": "算盘",
    "page": 17,
    "location": "H5 60 第一「回答」列",
    "hint": "计数用",
    "recognition": [
      {
        "label": "计算器",
        "mark": "*"
      },
      {
        "label": "算盘",
        "mark": "="
      },
      {
        "label": "门帘",
        "mark": "+"
      }
    ],
    "card": {
      "id": "bnt.card_60",
      "name": "命名图·算盘",
      "page": 30,
      "source": "SRC-02",
      "position": "60",
      "status": "已目视核对；待QA复核",
      "note": "外标和 H5 题目照合；图像编号与物理页独立"
    },
    "status": "原文已核对；待QA复核",
    "judgementStatus": "原文已核对；疑点待确认",
    "fields": {
      "initial": "bnt.item_60.initial_answer",
      "cue": "bnt.item_60.cue_attempts",
      "recognition": "bnt.item_60.recognition_answer",
      "judgement": "bnt.item_60.judgement"
    }
  }
];

  // 第二层深入提示词（AI 生成，逐层深入；第一层为 PDF 原表提示 item.hint）。
  // 说明：仅作原型演示用，需 QA/临床复核后定稿；不含完整答案词。
  var HINT2 = {
    2: '有粗枝干、能在夏天遮阴的多年生高大植物',
    3: '握在手中、前端尖细、用来写字的文具',
    6: '两片刀刃交叉、一开一合用来裁纸的工具',
    8: '枝头开放、有花瓣和香气、供人观赏的植物',
    9: '长形薄片带齿、来回拉动用来剖开木头的木工用具',
    12: '长柄、下端是成束毛枝，用来清除地面灰尘的用具',
    14: '长在朽木上的伞状菌类，常晒干后用来煲汤的食物',
    15: '三角形带挂钩、衣柜里用来撑起衣物的用具',
    16: '带两个大轮子、有靠背和扶手，供行动不便者乘坐推行的器具',
    17: '背上有驼峰、能在沙漠中长途行走的动物',
    21: '椭圆形网面和长柄，用来隔网击球的运动器具',
    22: '背着螺旋形硬壳、雨后慢慢爬行的软体动物',
    24: '头部像马头、身体直立、尾部卷曲的小型海洋鱼类',
    25: '前端尖锐、尾部带翼，瞄准靶心投掷的用品',
    30: '长方形小乐器，含在嘴边吹气、左右移动发声',
    31: '皮肤粗厚、鼻端长着单角或双角的大型陆地动物',
    33: '用冰块砌成、半球形的极地住所',
    36: '生在干旱地区、肉质茎带刺、叶片退化的植物',
    37: '商场里斜向运行、带扶手的阶梯式载人设备',
    38: '三角形框架上张着多根弦、用手拨奏的乐器',
    42: '两端接耳、一根软管连听头，用来听诊心肺的医疗器械',
    43: '埃及沙漠中古代国王的方锥形石造陵墓',
    46: '上口大、下管细，用来把液体灌进小口的器具',
    47: '两侧有键盘和按钮、中间风箱一拉一合发声的乐器',
    50: '两脚可张开、一脚尖一脚铅笔，用来画圆的文具',
    52: '三条可伸缩支腿、用来稳稳架住照相机的器材',
    54: '两柄带防滑套、前端夹口可夹紧小物件的五金工具',
    57: '公园里用木条搭成格架、让藤蔓攀爬的架子',
    59: '半圆形带刻度、用来测量角度大小的文具',
    60: '长方形木框里串着珠子、拨动珠子来计算的工具'
  };
  ITEMS.forEach(function (it) { it.hint2 = HINT2[it.no] || ''; });

  // T-028 显示条件控制项（resources/scales/bnt-v1.json 追加的布尔字段，非源题字段、无公共结果）：
  // cue_given → cue_attempts、recognition_given → recognition_answer（when = true）
  ITEMS.forEach(function (it) {
    it.fields.cueGiven = 'bnt.' + it.itemId + '.cue_given';
    it.fields.recognitionGiven = 'bnt.' + it.itemId + '.recognition_given';
  });

  var TOTAL_FIELD = {
    fieldId: 'bnt.total_score',
    label: 'BNT 人工总分',
    type: 'INTEGER',
    min: 0,
    max: 1000,
    source: { materialId: 'SRC-01', page: '16', item: 'H5' },
    note: '保留医疗评定者实录总分；有效范围与纳入阶段随口径确认（D06–D09），不自动求和'
  };

  var RULE = {
    scaleCode: 'BNT',
    label: '波士顿命名测验（BNT）',
    scaleVersion: '1',
    ruleVersion: 'ad-course-bnt-v1',
    itemSource: 'SRC-01 p16–17 H5',
    cardSource: 'SRC-02 p1–30',
    judgementOptions: '√=答对；X=答错（SRC-04）'
  };

  // 提示类型按原说明登记语义／语音（field-dictionary-t010.csv：cue_attempts 合法值与提示）
  var CUE_TYPES = ['语义', '语音'];

  // 按阶段人工判定：仅对实际施测阶段逐笔标记，不补记未施测阶段
  var JUDGEMENT_RESULTS = [
    { value: '正确', label: '√ 答对' },
    { value: '错误', label: 'X 答错' }
  ];

  function byNo(no) {
    for (var i = 0; i < ITEMS.length; i++) {
      if (ITEMS[i].no === no) return ITEMS[i];
    }
    return null;
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // 患者端语音输入：与仓库 MMSE 患者版（mmse-form-patient.html）同一套语音按钮与识别区。
  // STT 接口预留：后续接 faster-whisper；当前返回示例转写（命名图名称），用于辅助键盘填写。
  var SPEECH = {
    stt: function (audioBlob, item, target, callback) {
      setTimeout(function () {
        callback(null, item && item.name ? item.name : '');
      }, 0);
    }
  };

  window.BNT = {
    ITEMS: ITEMS,
    TOTAL_FIELD: TOTAL_FIELD,
    RULE: RULE,
    CUE_TYPES: CUE_TYPES,
    JUDGEMENT_RESULTS: JUDGEMENT_RESULTS,
    SPEECH: SPEECH,
    byNo: byNo,
    pad2: pad2,
    escapeHtml: escapeHtml
  };
})();
