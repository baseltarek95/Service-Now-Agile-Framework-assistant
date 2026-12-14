# Reading an HRSD change request form (نموذج طلب تغيير)

The form is one big table. The useful content sits in **nested tables inside the "الوصف / Description" cell**.

| Section in the form | What it holds | Goes to |
|---|---|---|
| معلومات المنتج / طالب التغيير | Product (خدماتي / معك), version, requester, department, date, author | Epic description |
| عنوان الطلب، نوع الطلب، الأولوية | Title, new requirement / enhancement / bug fix, priority (checkboxes) | Epic title, story priority |
| بطاقة الخدمة (nested table) | Service name, goal, owner, impact, beneficiaries, keywords | Form story — context |
| حقول الخدمة (nested table) | Field name, mandatory, validation, type, note, business rule. Rows like "عند اختيار (…) تظهر الحقول التالية" start a conditional group | Form story — fields table, "يظهر عند" column |
| التعهد / الإقرار (inside the fields table note) | Full undertaking text, often different per option | Form story — own section, in full |
| سير العمل (paragraphs) | Ordered approval steps per option | One workflow story per option |
| الأدوار (nested table) | Role → name → email | Workflow stories — approver column |
| الموافقة النهائية / مصادقة طلب التغيير | Sign-off names | Not a story; mention in epic if useful |

Checkbox values (`w14:checked`) tell you which type/priority is ticked. If you can't tell, ask rather than guess.

Usually **missing** from these forms: SLA durations, notification texts, rejection behaviour. Write SLA and notification stories anyway with these as open points, and list the rejection assumption in the preview.
