# Story format — examples

`rm_story` fields (Agile Development 2.0):

| Field | Type | Holds |
|---|---|---|
| `short_description` | text | Title |
| `description` | **plain text** — no tables | User story sentence, context, open points, source |
| `acceptance_criteria` | **HTML** | Tables + numbered ACs, built by the server from `tables` and `acceptance_criteria` |

The server turns `tables` and `acceptance_criteria` into HTML. Arabic is rendered right-to-left with CSS (ServiceNow strips the `dir` attribute). If you pass HTML yourself in `acceptance_criteria` and no `tables`, it is stored as is.

## Form story (Arabic)

```json
{
  "short_description": "نموذج طلب تصريح عمل — بطاقة الخدمة والحقول",
  "description": "بصفتي موظفاً في الوزارة، أريد تقديم طلب تصريح عمل من نموذج إلكتروني، حتى أحصل على التصاريح اللازمة للأعمال الميدانية.\n\nمالك الخدمة: إدارة الأمن والسلامة. المستفيدون: موظفو الوزارة.\n\nنقاط مفتوحة:\n- لا يوجد",
  "source_ref": "طلب التغيير رقم 10 — بطاقة الخدمة / حقول الخدمة",
  "tables": [
    {
      "title": "الحقول",
      "columns": ["#", "اسم الحقل", "إلزامي", "النوع", "يظهر عند", "ملاحظات / قواعد العمل"],
      "rows": [
        ["1", "مقدم الطلب", "نعم", "نصي", "الكل", "يُعبأ تلقائياً من النظام"],
        ["2", "نوع التصريح", "نعم", "قائمة منسدلة", "الكل", "تصريح عمل محدد / تصريح عمل عام"],
        ["3", "المسؤول", "نعم", "نصي", "محدد", "هل المسؤول هو مقدم الطلب؟"],
        ["4", "مرفق", "نعم", "مرفق", "عام", "يظهر: يجب ارفاق صورة من هويات العاملين"]
      ]
    },
    {
      "title": "نص التعهد — تصريح عمل محدد",
      "columns": ["#", "البند"],
      "rows": [["1", "مراعاة ساعات العمل، والمحافظة على نظافة الموقع..."], ["2", "عدم العمل خارج الموقع..."]]
    }
  ],
  "acceptance_criteria": "AC1: تظهر الخدمة على المنصة لموظفي الوزارة.\nAC2: تظهر حقول النوع المختار فقط كما في جدول الحقول.\nAC3: لا يمكن تقديم الطلب دون تعبئة الحقول الإلزامية والموافقة على التعهد."
}
```

## Workflow story

```json
{
  "short_description": "سير عمل تصريح العمل العام",
  "tables": [
    {
      "title": "مسار الموافقات — تصريح عمل عام",
      "columns": ["المستوى", "الدور", "المعتمد", "عند الموافقة", "عند الرفض"],
      "rows": [
        ["1", "إدارة التصاريح", "عبدالعزيز عبدالرحمن الجمعه", "ينتقل للمستوى 2", "يُغلق الطلب (مرفوض)"],
        ["2", "مدير وحدة الأمن", "سامي المشيطي", "ينتقل للمستوى 3", "يُغلق الطلب (مرفوض)"],
        ["3", "مدير إدارة الأمن والسلامة", "محمد صالح الغفيص", "يُعتمد الطلب", "يُغلق الطلب (مرفوض)"]
      ]
    }
  ],
  "acceptance_criteria": "AC1: تبدأ الموافقات بالتسلسل الموضح في الجدول.\nAC2: لا يُرسل طلب الموافقة لأي مستوى إلا بعد موافقة المستوى السابق.\nAC3: عند الرفض في أي مستوى يتوقف سير العمل ويُغلق الطلب."
}
```

## SLA story — table columns
`المرحلة | يبدأ عند | يتوقف عند | المدة | الجدول | عند التجاوز` — unknown durations: `نقطة مفتوحة`.

## Notifications story — table columns
`الحدث | المستلم | المحتوى | الرابط / الإجراء`.

## English column names
Fields: `# | Field | Mandatory | Type | Shown when | Notes`. Approvals: `Level | Role | Approver | On approve | On reject`. SLA: `Stage | Starts | Stops | Duration | Schedule | On breach`. Notifications: `Event | Recipient | Content | Link / action`.
