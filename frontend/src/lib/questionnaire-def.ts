// Generated from GCS_Customer_Questionnaire (02 Dec 26): the segments, questions, wording and option lists, in the sheet's order.
export type QType = "text" | "choice" | "multi" | "yesno" | "amount" | "percent" | "years" | "number" | "month" | "auto" | "table";
export type QDef = { no: string; label: string; type: QType; options?: string[]; eg?: string; sub?: string };
export type SegDef = { no: number; title: string; subs: { id: string; title: string }[]; qs: QDef[] };

export const SEGMENTS: SegDef[] = [
 {
  "no": 1,
  "title": "Customer basic details",
  "subs": [],
  "qs": [
   {
    "no": "1.1",
    "label": "Full name of applicant (as per PAN)",
    "type": "text",
    "eg": "Rahul Sharma"
   },
   {
    "no": "1.2",
    "label": "Mobile number",
    "type": "text",
    "eg": "98200 12345"
   },
   {
    "no": "1.3",
    "label": "Email ID",
    "type": "text",
    "eg": "rahul@email.com"
   },
   {
    "no": "1.4",
    "label": "City",
    "type": "choice",
    "options": [
     "Mumbai",
     "Thane",
     "Navi Mumbai",
     "Pune",
     "Other"
    ]
   },
   {
    "no": "1.5",
    "label": "You are (applicant profile)",
    "type": "choice",
    "options": [
     "Salaried",
     "Proprietor",
     "Partner",
     "Director",
     "Professional",
     "NRI",
     "Other"
    ]
   },
   {
    "no": "1.6",
    "label": "Age of applicant (years)",
    "type": "number",
    "eg": "38"
   },
   {
    "no": "1.7",
    "label": "Best time to call the customer",
    "type": "choice",
    "options": [
     "Morning (9 am to 12 noon)",
     "Afternoon (12 noon to 4 pm)",
     "Evening (4 pm to 8 pm)",
     "Any time"
    ]
   }
  ]
 },
 {
  "no": 2,
  "title": "Loan requirement",
  "subs": [],
  "qs": [
   {
    "no": "2.1",
    "label": "Loan product required",
    "type": "choice",
    "options": [
     "Home Loan (HL)",
     "Loan Against Property (LAP)",
     "Business Loan (BL)",
     "Personal Loan (PL)",
     "Working Capital",
     "OD",
     "CC",
     "Education Loan (EL)",
     "Auto Loan (AL)",
     "BT + Top-Up",
     "Lease Rental Discounting (LRD)",
     "Micro LAP",
     "Secured DLOD",
     "Project Funding",
     "Micro Business Loan",
     "Unsecured DOD",
     "Professional Loan",
     "Private Funding",
     "CGTMSE Funding",
     "Machine Loan",
     "Bank Guarantee",
     "Letter of Credit",
     "Bill Discounting",
     "Education Infrastructure Loan",
     "Used Car Loan",
     "Car Refinance",
     "Commercial Vehicle Loan",
     "Loan Against Securities",
     "Other"
    ]
   },
   {
    "no": "2.2",
    "label": "Loan amount required (₹)",
    "type": "amount",
    "eg": "7500000"
   },
   {
    "no": "2.3",
    "label": "Purpose or end use of loan",
    "type": "choice",
    "options": [
     "Property Purchase",
     "Business Expansion",
     "Working Capital",
     "BT + Top-Up",
     "Personal",
     "Other"
    ]
   },
   {
    "no": "2.4",
    "label": "Brief details of end use",
    "type": "text",
    "eg": "Purchase of 2 BHK flat in Thane"
   },
   {
    "no": "2.5",
    "label": "Customer's expected interest rate (ROI) (%)",
    "type": "percent",
    "eg": "9.00%"
   },
   {
    "no": "2.6",
    "label": "Preferred loan tenure (years)",
    "type": "years",
    "eg": "20"
   }
  ]
 },
 {
  "no": 3,
  "title": "Property details",
  "subs": [
   {
    "id": "3A",
    "title": "Resale Property"
   },
   {
    "id": "3B",
    "title": "Builder Purchase"
   },
   {
    "id": "3C",
    "title": "Self-Owned Property (LAP)"
   }
  ],
  "qs": [
   {
    "no": "3.1",
    "label": "Transaction type",
    "type": "choice",
    "options": [
     "Resale Property",
     "Builder Purchase",
     "Self-Owned Property (LAP)"
    ]
   },
   {
    "no": "3A.1",
    "label": "Property type",
    "type": "choice",
    "options": [
     "Flat",
     "Office",
     "Commercial",
     "Industrial",
     "Other"
    ],
    "sub": "3A"
   },
   {
    "no": "3A.2",
    "label": "Property location",
    "type": "text",
    "eg": "Kopri, Thane East",
    "sub": "3A"
   },
   {
    "no": "3A.3",
    "label": "Configuration",
    "type": "choice",
    "options": [
     "1 RK",
     "1 BHK",
     "2 BHK",
     "3 BHK",
     "4 BHK",
     "Other"
    ],
    "sub": "3A"
   },
   {
    "no": "3A.4",
    "label": "Area (sq. ft.)",
    "type": "number",
    "eg": "650",
    "sub": "3A"
   },
   {
    "no": "3A.5",
    "label": "Area type",
    "type": "choice",
    "options": [
     "Carpet",
     "Built-Up"
    ],
    "sub": "3A"
   },
   {
    "no": "3A.6",
    "label": "Building name",
    "type": "text",
    "eg": "Sai Heights",
    "sub": "3A"
   },
   {
    "no": "3A.7",
    "label": "Total floors in building or tower",
    "type": "number",
    "eg": "22",
    "sub": "3A"
   },
   {
    "no": "3A.8",
    "label": "Customer's flat is on which floor",
    "type": "number",
    "eg": "9",
    "sub": "3A"
   },
   {
    "no": "3A.9",
    "label": "Token amount paid (₹)",
    "type": "amount",
    "eg": "200000",
    "sub": "3A"
   },
   {
    "no": "3A.10",
    "label": "Agreement Value (AV) (₹)",
    "type": "amount",
    "eg": "9000000",
    "sub": "3A"
   },
   {
    "no": "3A.11",
    "label": "Approx. Market Value (MV) (₹)",
    "type": "amount",
    "eg": "9500000",
    "sub": "3A"
   },
   {
    "no": "3A.12",
    "label": "Present owner(s) of the property",
    "type": "text",
    "eg": "Mr. Suresh Patil",
    "sub": "3A"
   },
   {
    "no": "3B.1",
    "label": "Property status",
    "type": "choice",
    "options": [
     "Ready to Move",
     "Under Construction"
    ],
    "sub": "3B"
   },
   {
    "no": "3B.2",
    "label": "Expected possession date",
    "type": "month",
    "eg": "Dec 2027",
    "sub": "3B"
   },
   {
    "no": "3B.3",
    "label": "Construction completed up to (floor, stage or %)",
    "type": "text",
    "eg": "12th floor slab (about 55%)",
    "sub": "3B"
   },
   {
    "no": "3B.4",
    "label": "Property type",
    "type": "choice",
    "options": [
     "Residential Flat",
     "Office",
     "Shop",
     "Commercial",
     "Industrial",
     "Other"
    ],
    "sub": "3B"
   },
   {
    "no": "3B.5",
    "label": "Project name",
    "type": "text",
    "eg": "Lodha Palava",
    "sub": "3B"
   },
   {
    "no": "3B.6",
    "label": "Builder name",
    "type": "text",
    "eg": "XYZ Developers",
    "sub": "3B"
   },
   {
    "no": "3B.7",
    "label": "Project location",
    "type": "text",
    "eg": "Dombivli East",
    "sub": "3B"
   },
   {
    "no": "3B.8",
    "label": "Configuration",
    "type": "choice",
    "options": [
     "1 RK",
     "1 BHK",
     "2 BHK",
     "3 BHK",
     "Other"
    ],
    "sub": "3B"
   },
   {
    "no": "3B.9",
    "label": "Area (sq. ft.)",
    "type": "number",
    "eg": "450",
    "sub": "3B"
   },
   {
    "no": "3B.10",
    "label": "Area type",
    "type": "choice",
    "options": [
     "Carpet",
     "Built-Up"
    ],
    "sub": "3B"
   },
   {
    "no": "3B.11",
    "label": "Total floors in tower",
    "type": "number",
    "eg": "30",
    "sub": "3B"
   },
   {
    "no": "3B.12",
    "label": "Customer's flat is on which floor",
    "type": "number",
    "eg": "14",
    "sub": "3B"
   },
   {
    "no": "3B.13",
    "label": "Token or OCR amount paid (₹)",
    "type": "amount",
    "eg": "300000",
    "sub": "3B"
   },
   {
    "no": "3B.14",
    "label": "Deal value or Agreement Value (AV) (₹)",
    "type": "amount",
    "eg": "7800000",
    "sub": "3B"
   },
   {
    "no": "3C.1",
    "label": "Property type",
    "type": "choice",
    "options": [
     "Residential Flat",
     "Commercial",
     "Industrial",
     "NA Land",
     "Other"
    ],
    "sub": "3C"
   },
   {
    "no": "3C.2",
    "label": "Property location",
    "type": "text",
    "eg": "Andheri East, Mumbai",
    "sub": "3C"
   },
   {
    "no": "3C.3",
    "label": "Area (sq. ft.)",
    "type": "number",
    "eg": "900",
    "sub": "3C"
   },
   {
    "no": "3C.4",
    "label": "Area type",
    "type": "choice",
    "options": [
     "Carpet",
     "Built-Up"
    ],
    "sub": "3C"
   },
   {
    "no": "3C.5",
    "label": "Property occupancy",
    "type": "choice",
    "options": [
     "Self-Occupied",
     "Rented",
     "Vacant"
    ],
    "sub": "3C"
   },
   {
    "no": "3C.5a",
    "label": "If Rented: monthly rent received (₹)",
    "type": "amount",
    "eg": "25000",
    "sub": "3C"
   },
   {
    "no": "3C.6",
    "label": "Approx. Market Value (MV) (₹)",
    "type": "amount",
    "eg": "25000000",
    "sub": "3C"
   },
   {
    "no": "3C.7",
    "label": "Present owner(s) of the property",
    "type": "text",
    "eg": "Self and spouse",
    "sub": "3C"
   },
   {
    "no": "3C.8",
    "label": "Is there any existing loan or mortgage on this property?",
    "type": "yesno",
    "sub": "3C"
   }
  ]
 },
 {
  "no": 4,
  "title": "Income and occupation details",
  "subs": [
   {
    "id": "4A",
    "title": "Salaried"
   },
   {
    "id": "4B",
    "title": "Self-Employed or Business Owner or Professional"
   }
  ],
  "qs": [
   {
    "no": "4A.1",
    "label": "Company name",
    "type": "text",
    "eg": "Tata Consultancy Services",
    "sub": "4A"
   },
   {
    "no": "4A.2",
    "label": "Company constitution",
    "type": "choice",
    "options": [
     "Proprietorship",
     "Partnership",
     "Pvt Ltd",
     "Ltd",
     "Government",
     "PSU",
     "Other"
    ],
    "sub": "4A"
   },
   {
    "no": "4A.3",
    "label": "Designation",
    "type": "text",
    "eg": "Senior Manager",
    "sub": "4A"
   },
   {
    "no": "4A.4",
    "label": "Working with current company since (month and year)",
    "type": "month",
    "eg": "Apr 2019",
    "sub": "4A"
   },
   {
    "no": "4A.5",
    "label": "Gross monthly salary (₹)",
    "type": "amount",
    "eg": "120000",
    "sub": "4A"
   },
   {
    "no": "4A.6",
    "label": "Net monthly salary (₹)",
    "type": "amount",
    "eg": "98000",
    "sub": "4A"
   },
   {
    "no": "4A.7",
    "label": "How is the salary credited?",
    "type": "choice",
    "options": [
     "Bank Transfer",
     "Cash",
     "Part Bank",
     "Part Cash"
    ],
    "sub": "4A"
   },
   {
    "no": "4A.8",
    "label": "Working with the current company for less than 2 years?",
    "type": "yesno",
    "sub": "4A"
   },
   {
    "no": "4A.9",
    "label": "If Yes: previous company name",
    "type": "text",
    "sub": "4A"
   },
   {
    "no": "4A.10",
    "label": "If Yes: previous employment period or experience",
    "type": "text",
    "eg": "3 years 6 months",
    "sub": "4A"
   },
   {
    "no": "4A.11",
    "label": "If Yes: previous relieving or experience letter available?",
    "type": "yesno",
    "sub": "4A"
   },
   {
    "no": "4B.1",
    "label": "Business name",
    "type": "text",
    "eg": "Shree Traders",
    "sub": "4B"
   },
   {
    "no": "4B.2",
    "label": "Business constitution",
    "type": "choice",
    "options": [
     "Proprietorship",
     "Partnership",
     "LLP",
     "Pvt Ltd",
     "Ltd",
     "Other"
    ],
    "sub": "4B"
   },
   {
    "no": "4B.3",
    "label": "Nature of business",
    "type": "choice",
    "options": [
     "Trader",
     "Manufacturer",
     "Service Provider",
     "Contractor",
     "Wholesaler",
     "Distributor",
     "Retailer",
     "Professional",
     "Other"
    ],
    "sub": "4B"
   },
   {
    "no": "4B.4",
    "label": "If Professional: category",
    "type": "choice",
    "options": [
     "Doctor",
     "Chartered Accountant (CA)",
     "Architect",
     "Lawyer",
     "Other"
    ],
    "sub": "4B"
   },
   {
    "no": "4B.5",
    "label": "Brief business activity or profile",
    "type": "text",
    "eg": "Wholesale trading of electrical goods",
    "sub": "4B"
   },
   {
    "no": "4B.6",
    "label": "Business premises",
    "type": "choice",
    "options": [
     "Owned",
     "Rented"
    ],
    "sub": "4B"
   },
   {
    "no": "4B.6a",
    "label": "If Rented: monthly rent paid for the business premises (₹)",
    "type": "amount",
    "eg": "30000",
    "sub": "4B"
   },
   {
    "no": "4B.7",
    "label": "Business or office location",
    "type": "text",
    "eg": "Dadar, Mumbai",
    "sub": "4B"
   },
   {
    "no": "4B.8",
    "label": "Factory or unit location (if any)",
    "type": "text",
    "eg": "Bhiwandi",
    "sub": "4B"
   },
   {
    "no": "4B.8a",
    "label": "Factory or unit premises",
    "type": "choice",
    "options": [
     "Owned",
     "Rented"
    ],
    "sub": "4B"
   },
   {
    "no": "4B.8b",
    "label": "If Rented: monthly rent paid for the factory or unit (₹)",
    "type": "amount",
    "eg": "40000",
    "sub": "4B"
   },
   {
    "no": "4B.9",
    "label": "Business vintage: operating since (month and year)",
    "type": "month",
    "eg": "Jun 2015",
    "sub": "4B"
   },
   {
    "no": "4B.10",
    "label": "Number of staff or workers",
    "type": "number",
    "eg": "12",
    "sub": "4B"
   },
   {
    "no": "4B.11",
    "label": "Which bank accounts does the business have (Current or CC or OD) and how many?",
    "type": "text",
    "eg": "2 Current, 1 CC",
    "sub": "4B"
   }
  ]
 },
 {
  "no": 5,
  "title": "ITR, GST and financial details",
  "subs": [],
  "qs": [
   {
    "no": "5.1",
    "label": "Is GST applicable or registered?",
    "type": "yesno"
   },
   {
    "no": "5.2",
    "label": "If Yes: are the last 12 months' GSTR-3B available?",
    "type": "yesno"
   },
   {
    "no": "5.3",
    "label": "Do you file ITR?",
    "type": "yesno"
   },
   {
    "no": "5.4",
    "label": "If Yes: ITR filing since (year)",
    "type": "number",
    "eg": "2016"
   },
   {
    "no": "5.5",
    "label": "Are the financials or ITR audited?",
    "type": "choice",
    "options": [
     "Yes",
     "No",
     "Not Sure"
    ]
   },
   {
    "no": "5.6",
    "label": "Form 16 available?",
    "type": "yesno"
   },
   {
    "no": "5.7",
    "label": "Turnover, Net Profit, Depreciation and Bank Interest for the last 2 years",
    "type": "table"
   }
  ]
 },
 {
  "no": 6,
  "title": "Additional earning member or co-applicant income",
  "subs": [],
  "qs": [
   {
    "no": "6.1",
    "label": "Is there any additional earning member or co-applicant?",
    "type": "yesno"
   }
  ]
 },
 {
  "no": 7,
  "title": "Other existing properties of the customer",
  "subs": [],
  "qs": [
   {
    "no": "7.1",
    "label": "Does the customer own any other property?",
    "type": "yesno"
   }
  ]
 },
 {
  "no": 8,
  "title": "Additional rental income",
  "subs": [],
  "qs": [
   {
    "no": "8.1",
    "label": "Is there any additional rental income?",
    "type": "yesno"
   },
   {
    "no": "8.2",
    "label": "Total monthly rental income (added up from the table below)",
    "type": "auto"
   }
  ]
 },
 {
  "no": 9,
  "title": "Existing loans and monthly obligations",
  "subs": [],
  "qs": [
   {
    "no": "9.1",
    "label": "Does the customer have any running loans or EMIs?",
    "type": "yesno"
   },
   {
    "no": "9.2",
    "label": "Total monthly EMI (added up from the table below)",
    "type": "auto"
   },
   {
    "no": "9.3",
    "label": "Total current outstanding (added up from the table below)",
    "type": "auto"
   }
  ]
 },
 {
  "no": 10,
  "title": "Credit and CIBIL profile",
  "subs": [],
  "qs": [
   {
    "no": "10.1",
    "label": "CIBIL score (exact, 300 to 900)",
    "type": "number",
    "eg": "742"
   },
   {
    "no": "10.2",
    "label": "Any credit or repayment concern or issue?",
    "type": "yesno"
   },
   {
    "no": "10.3",
    "label": "If Yes: select all that apply",
    "type": "multi",
    "options": [
     "EMI Delay",
     "EMI Bounce",
     "Overdue",
     "Loan Settlement",
     "Write-Off",
     "Cheque Bounce",
     "Credit Card Overdue",
     "CIBIL Reporting Issue",
     "Other"
    ]
   },
   {
    "no": "10.4",
    "label": "Brief details of the concern or issue",
    "type": "text",
    "eg": "2 EMIs delayed in 2024, now regular"
   }
  ]
 },
 {
  "no": 11,
  "title": "Previous or current loan applications",
  "subs": [],
  "qs": [
   {
    "no": "11.1",
    "label": "Has the customer applied with any other bank or NBFC for this loan?",
    "type": "yesno"
   },
   {
    "no": "11.2",
    "label": "If Yes: bank or NBFC name",
    "type": "text",
    "eg": "ICICI Bank"
   },
   {
    "no": "11.3",
    "label": "Application status",
    "type": "choice",
    "options": [
     "Applied",
     "Under Process",
     "Approved",
     "Sanctioned",
     "Declined",
     "On Hold",
     "Withdrawn",
     "Other"
    ]
   },
   {
    "no": "11.4",
    "label": "Reason or remarks, if any",
    "type": "text",
    "eg": "Low CIBIL score"
   }
  ]
 },
 {
  "no": 12,
  "title": "Product specific questions",
  "subs": [
   {
    "id": "12A",
    "title": "Lease rental discounting"
   },
   {
    "id": "12B",
    "title": "Home loan"
   },
   {
    "id": "12C",
    "title": "Balance transfer and top-up"
   },
   {
    "id": "12D",
    "title": "Loan against property"
   },
   {
    "id": "12E",
    "title": "Micro loan against property"
   },
   {
    "id": "12F",
    "title": "Secured drop-line overdraft"
   },
   {
    "id": "12G",
    "title": "Project funding"
   },
   {
    "id": "12H",
    "title": "Personal loan"
   },
   {
    "id": "12I",
    "title": "Business loan"
   },
   {
    "id": "12J",
    "title": "Micro business loan"
   },
   {
    "id": "12K",
    "title": "Unsecured drop-line overdraft"
   },
   {
    "id": "12L",
    "title": "Professional loan"
   },
   {
    "id": "12M",
    "title": "Private funding"
   },
   {
    "id": "12N",
    "title": "CGTMSE funding"
   },
   {
    "id": "12O",
    "title": "Machinery loan"
   },
   {
    "id": "12P",
    "title": "Working capital term loan"
   },
   {
    "id": "12Q",
    "title": "Cash credit"
   },
   {
    "id": "12R",
    "title": "Overdraft"
   },
   {
    "id": "12S",
    "title": "Bank guarantee"
   },
   {
    "id": "12T",
    "title": "Letter of credit"
   },
   {
    "id": "12U",
    "title": "Bill discounting"
   },
   {
    "id": "12V",
    "title": "Education loan"
   },
   {
    "id": "12W",
    "title": "Education infrastructure loan"
   },
   {
    "id": "12X",
    "title": "New car loan"
   },
   {
    "id": "12Y",
    "title": "Used car loan"
   },
   {
    "id": "12Z",
    "title": "Car refinance"
   },
   {
    "id": "12AA",
    "title": "Commercial vehicle loan"
   },
   {
    "id": "12AB",
    "title": "Loan against securities"
   }
  ],
  "qs": [
   {
    "no": "12A.1",
    "label": "What is the monthly rental income from the leased property? (₹)",
    "type": "amount",
    "sub": "12A"
   },
   {
    "no": "12A.2",
    "label": "What type of property is leased?",
    "type": "choice",
    "options": [
     "Office",
     "Shop or retail space",
     "Warehouse",
     "Mall or multi-tenant building",
     "Educational institute",
     "Hotel or service apartments",
     "Other"
    ],
    "sub": "12A"
   },
   {
    "no": "12A.3",
    "label": "Where is the property located?",
    "type": "text",
    "sub": "12A"
   },
   {
    "no": "12A.4",
    "label": "Who is the tenant?",
    "type": "text",
    "sub": "12A"
   },
   {
    "no": "12A.5",
    "label": "What is the tenant category?",
    "type": "choice",
    "options": [
     "Company",
     "Government or PSU",
     "Individual",
     "More than one tenant",
     "Other"
    ],
    "sub": "12A"
   },
   {
    "no": "12A.6",
    "label": "Is the lease agreement registered?",
    "type": "yesno",
    "sub": "12A"
   },
   {
    "no": "12A.7",
    "label": "When does the lease expire? (month and year)",
    "type": "month",
    "sub": "12A"
   },
   {
    "no": "12A.8",
    "label": "What is the remaining lease period? (years)",
    "type": "years",
    "sub": "12A"
   },
   {
    "no": "12A.9",
    "label": "Is the rent credited directly to the customer's bank account?",
    "type": "yesno",
    "sub": "12A"
   },
   {
    "no": "12A.10",
    "label": "Is the property currently mortgaged?",
    "type": "yesno",
    "sub": "12A"
   },
   {
    "no": "12A.11",
    "label": "What is the market value of the property? (₹)",
    "type": "amount",
    "sub": "12A"
   },
   {
    "no": "12B.1",
    "label": "What is the purpose of the home loan?",
    "type": "choice",
    "options": [
     "Ready property purchase",
     "Under-construction property",
     "Resale property",
     "Plot purchase",
     "Construction on owned plot",
     "Home extension or renovation",
     "NRI home purchase"
    ],
    "sub": "12B"
   },
   {
    "no": "12C.1",
    "label": "Which existing loan is to be transferred?",
    "type": "choice",
    "options": [
     "Home Loan",
     "LAP",
     "Business Loan",
     "Other secured loan"
    ],
    "sub": "12C"
   },
   {
    "no": "12C.2",
    "label": "How has the repayment track record been?",
    "type": "choice",
    "options": [
     "Always on time",
     "Some delays",
     "Frequent delays"
    ],
    "sub": "12C"
   },
   {
    "no": "12C.3",
    "label": "Are any EMIs currently overdue or pending?",
    "type": "yesno",
    "sub": "12C"
   },
   {
    "no": "12C.4",
    "label": "Is an additional top-up loan required?",
    "type": "yesno",
    "sub": "12C"
   },
   {
    "no": "12C.5",
    "label": "If yes, what top-up amount is required? (₹)",
    "type": "amount",
    "sub": "12C"
   },
   {
    "no": "12C.6",
    "label": "Are the latest loan statement and sanction letter available?",
    "type": "yesno",
    "sub": "12C"
   },
   {
    "no": "12C.7",
    "label": "For an OD or DLOD takeover: what are the sanctioned limit, utilised amount, drawing power and available limit?",
    "type": "text",
    "sub": "12C"
   },
   {
    "no": "12C.8",
    "label": "For an OD or DLOD takeover: what are the interest debited, limit reduction schedule, renewal date and maturity date?",
    "type": "text",
    "sub": "12C"
   },
   {
    "no": "12D.1",
    "label": "Is the property jointly owned?",
    "type": "yesno",
    "sub": "12D"
   },
   {
    "no": "12E.1",
    "label": "Are bank statements or other income proofs available?",
    "type": "yesno",
    "sub": "12E"
   },
   {
    "no": "12F.1",
    "label": "Is this a new DLOD facility or a balance transfer?",
    "type": "choice",
    "options": [
     "Fresh",
     "Balance transfer"
    ],
    "sub": "12F"
   },
   {
    "no": "12F.2",
    "label": "Which bank currently provides the facility?",
    "type": "text",
    "sub": "12F"
   },
   {
    "no": "12F.3",
    "label": "What is the existing sanctioned DLOD limit? (₹)",
    "type": "amount",
    "sub": "12F"
   },
   {
    "no": "12F.4",
    "label": "What is the current outstanding or utilised amount? (₹)",
    "type": "amount",
    "sub": "12F"
   },
   {
    "no": "12F.5",
    "label": "What is the available drawing power? (₹)",
    "type": "amount",
    "sub": "12F"
   },
   {
    "no": "12F.6",
    "label": "What is the current rate of interest? (%)",
    "type": "percent",
    "sub": "12F"
   },
   {
    "no": "12F.7",
    "label": "What is the monthly interest debit? (₹)",
    "type": "amount",
    "sub": "12F"
   },
   {
    "no": "12F.8",
    "label": "What is the remaining tenure? (years)",
    "type": "years",
    "sub": "12F"
   },
   {
    "no": "12F.9",
    "label": "What is the limit reduction schedule?",
    "type": "text",
    "sub": "12F"
   },
   {
    "no": "12F.10",
    "label": "When is the facility due for renewal or maturity? (month and year)",
    "type": "month",
    "sub": "12F"
   },
   {
    "no": "12F.11",
    "label": "Are there any overdue amounts or account irregularities?",
    "type": "yesno",
    "sub": "12F"
   },
   {
    "no": "12F.12",
    "label": "What is the monthly business cash flow? (₹)",
    "type": "amount",
    "sub": "12F"
   },
   {
    "no": "12G.1",
    "label": "What type of project is being developed?",
    "type": "choice",
    "options": [
     "Residential",
     "Commercial",
     "Industrial",
     "Mixed use"
    ],
    "sub": "12G"
   },
   {
    "no": "12G.2",
    "label": "Where is the project located?",
    "type": "text",
    "sub": "12G"
   },
   {
    "no": "12G.3",
    "label": "What is the total estimated project cost? (₹)",
    "type": "amount",
    "sub": "12G"
   },
   {
    "no": "12G.4",
    "label": "What is the current stage of completion?",
    "type": "text",
    "sub": "12G"
   },
   {
    "no": "12G.5",
    "label": "Is the land already owned or being purchased?",
    "type": "choice",
    "options": [
     "Owned",
     "Being purchased"
    ],
    "sub": "12G"
   },
   {
    "no": "12G.6",
    "label": "Is the title to the land clear?",
    "type": "yesno",
    "sub": "12G"
   },
   {
    "no": "12G.7",
    "label": "Are the required development approvals in place?",
    "type": "yesno",
    "sub": "12G"
   },
   {
    "no": "12G.8",
    "label": "What is the RERA registration status?",
    "type": "choice",
    "options": [
     "Yes",
     "No",
     "Not applicable"
    ],
    "sub": "12G"
   },
   {
    "no": "12G.9",
    "label": "What is the developer's experience in similar projects?",
    "type": "text",
    "sub": "12G"
   },
   {
    "no": "12G.10",
    "label": "What sales and collections are expected from the project?",
    "type": "text",
    "sub": "12G"
   },
   {
    "no": "12G.11",
    "label": "Is there any existing project finance? Please give details.",
    "type": "text",
    "sub": "12G"
   },
   {
    "no": "12G.12",
    "label": "When is the project expected to be completed? (month and year)",
    "type": "month",
    "sub": "12G"
   },
   {
    "no": "12H.1",
    "label": "What is the total work experience? (years)",
    "type": "years",
    "sub": "12H"
   },
   {
    "no": "12I.1",
    "label": "Are audited financial statements available?",
    "type": "yesno",
    "sub": "12I"
   },
   {
    "no": "12I.2",
    "label": "What is the average monthly bank credit? (₹)",
    "type": "amount",
    "sub": "12I"
   },
   {
    "no": "12I.3",
    "label": "Can collateral security be offered, if required?",
    "type": "yesno",
    "sub": "12I"
   },
   {
    "no": "12J.1",
    "label": "What are the approximate monthly sales? (₹)",
    "type": "amount",
    "sub": "12J"
   },
   {
    "no": "12J.2",
    "label": "Does the business have a current account?",
    "type": "yesno",
    "sub": "12J"
   },
   {
    "no": "12J.3",
    "label": "What is the average monthly bank balance? (₹)",
    "type": "amount",
    "sub": "12J"
   },
   {
    "no": "12K.1",
    "label": "Is this a new facility or a balance transfer?",
    "type": "choice",
    "options": [
     "Fresh",
     "Balance transfer"
    ],
    "sub": "12K"
   },
   {
    "no": "12K.2",
    "label": "What is the monthly banking turnover? (₹)",
    "type": "amount",
    "sub": "12K"
   },
   {
    "no": "12K.3",
    "label": "Are audited financial statements available?",
    "type": "yesno",
    "sub": "12K"
   },
   {
    "no": "12K.4",
    "label": "What is the average bank balance? (₹)",
    "type": "amount",
    "sub": "12K"
   },
   {
    "no": "12K.5",
    "label": "How is the overdraft limit expected to be utilised?",
    "type": "text",
    "sub": "12K"
   },
   {
    "no": "12L.1",
    "label": "What is the highest professional qualification?",
    "type": "text",
    "sub": "12L"
   },
   {
    "no": "12L.2",
    "label": "Is a valid professional registration held?",
    "type": "yesno",
    "sub": "12L"
   },
   {
    "no": "12L.3",
    "label": "Is the practice carried out individually or through a firm?",
    "type": "choice",
    "options": [
     "Individually",
     "Through a firm"
    ],
    "sub": "12L"
   },
   {
    "no": "12L.4",
    "label": "How many years of professional experience?",
    "type": "years",
    "sub": "12L"
   },
   {
    "no": "12L.5",
    "label": "What is the annual professional income? (₹)",
    "type": "amount",
    "sub": "12L"
   },
   {
    "no": "12M.1",
    "label": "What is the expected source of repayment?",
    "type": "text",
    "sub": "12M"
   },
   {
    "no": "12M.2",
    "label": "By when is repayment expected? (month and year)",
    "type": "month",
    "sub": "12M"
   },
   {
    "no": "12M.3",
    "label": "Can post-dated cheques or other repayment instruments be provided?",
    "type": "yesno",
    "sub": "12M"
   },
   {
    "no": "12M.4",
    "label": "What security or guarantee can be offered?",
    "type": "text",
    "sub": "12M"
   },
   {
    "no": "12N.1",
    "label": "Is the requirement for a term loan, working capital or both?",
    "type": "choice",
    "options": [
     "Term loan",
     "Working capital",
     "Both"
    ],
    "sub": "12N"
   },
   {
    "no": "12N.2",
    "label": "Are financial statements for the last 2 to 3 years available?",
    "type": "yesno",
    "sub": "12N"
   },
   {
    "no": "12N.3",
    "label": "Is any collateral already provided to another lender?",
    "type": "yesno",
    "sub": "12N"
   },
   {
    "no": "12O.1",
    "label": "What machinery or equipment is to be financed?",
    "type": "text",
    "sub": "12O"
   },
   {
    "no": "12O.2",
    "label": "Is the machinery new or used?",
    "type": "choice",
    "options": [
     "New",
     "Used"
    ],
    "sub": "12O"
   },
   {
    "no": "12O.3",
    "label": "Who is the manufacturer?",
    "type": "text",
    "sub": "12O"
   },
   {
    "no": "12O.4",
    "label": "Is a quotation or proforma invoice available?",
    "type": "yesno",
    "sub": "12O"
   },
   {
    "no": "12O.5",
    "label": "What is the total equipment cost, including GST? (₹)",
    "type": "amount",
    "sub": "12O"
   },
   {
    "no": "12O.6",
    "label": "What is the customer's own contribution? (₹)",
    "type": "amount",
    "sub": "12O"
   },
   {
    "no": "12O.7",
    "label": "Is the equipment sourced in India or imported?",
    "type": "choice",
    "options": [
     "India",
     "Imported"
    ],
    "sub": "12O"
   },
   {
    "no": "12O.8",
    "label": "Is this a new purchase or refinance of existing equipment?",
    "type": "choice",
    "options": [
     "Purchase",
     "Refinance"
    ],
    "sub": "12O"
   },
   {
    "no": "12O.9",
    "label": "Is the equipment already hypothecated to a lender?",
    "type": "yesno",
    "sub": "12O"
   },
   {
    "no": "12P.1",
    "label": "Is the loan for fresh working capital or for regularisation of an existing CC or OD account?",
    "type": "choice",
    "options": [
     "Fresh working capital",
     "Regularisation of CC or OD"
    ],
    "sub": "12P"
   },
   {
    "no": "12P.2",
    "label": "What is the gross profit? (₹)",
    "type": "amount",
    "sub": "12P"
   },
   {
    "no": "12P.3",
    "label": "What is the monthly business cash flow? (₹)",
    "type": "amount",
    "sub": "12P"
   },
   {
    "no": "12P.4",
    "label": "What are the existing CC or OD limits? (₹)",
    "type": "amount",
    "sub": "12P"
   },
   {
    "no": "12P.5",
    "label": "What amount of the limit is currently utilised? (₹)",
    "type": "amount",
    "sub": "12P"
   },
   {
    "no": "12P.6",
    "label": "Are audited financial statements available?",
    "type": "yesno",
    "sub": "12P"
   },
   {
    "no": "12P.7",
    "label": "What is the average monthly bank balance? (₹)",
    "type": "amount",
    "sub": "12P"
   },
   {
    "no": "12Q.1",
    "label": "Is this a new cash credit limit, an enhancement or a takeover?",
    "type": "choice",
    "options": [
     "Fresh",
     "Enhancement",
     "Takeover"
    ],
    "sub": "12Q"
   },
   {
    "no": "12Q.2",
    "label": "What is the projected annual turnover? (₹)",
    "type": "amount",
    "sub": "12Q"
   },
   {
    "no": "12Q.3",
    "label": "What is the current value of stock? (₹)",
    "type": "amount",
    "sub": "12Q"
   },
   {
    "no": "12Q.4",
    "label": "What is the amount of outstanding debtors? (₹)",
    "type": "amount",
    "sub": "12Q"
   },
   {
    "no": "12Q.5",
    "label": "What is the amount of outstanding creditors? (₹)",
    "type": "amount",
    "sub": "12Q"
   },
   {
    "no": "12Q.6",
    "label": "Is stock maintained on a regular basis?",
    "type": "yesno",
    "sub": "12Q"
   },
   {
    "no": "12Q.7",
    "label": "Are monthly stock statements available?",
    "type": "yesno",
    "sub": "12Q"
   },
   {
    "no": "12Q.8",
    "label": "What are the existing CC or OD limits?",
    "type": "text",
    "sub": "12Q"
   },
   {
    "no": "12Q.9",
    "label": "Which bank currently handles the business accounts?",
    "type": "text",
    "sub": "12Q"
   },
   {
    "no": "12R.1",
    "label": "Is this a new overdraft or a takeover of an existing one?",
    "type": "choice",
    "options": [
     "Fresh",
     "Takeover"
    ],
    "sub": "12R"
   },
   {
    "no": "12R.2",
    "label": "Against what security is the overdraft required?",
    "type": "choice",
    "options": [
     "Property",
     "Fixed deposit",
     "Securities",
     "No collateral"
    ],
    "sub": "12R"
   },
   {
    "no": "12R.3",
    "label": "With which bank is the current account held?",
    "type": "text",
    "sub": "12R"
   },
   {
    "no": "12R.4",
    "label": "What is the average monthly bank credit? (₹)",
    "type": "amount",
    "sub": "12R"
   },
   {
    "no": "12R.5",
    "label": "What is the proposed source of repayment?",
    "type": "text",
    "sub": "12R"
   },
   {
    "no": "12R.6",
    "label": "What is the value of the property, fixed deposit or securities offered? (₹)",
    "type": "amount",
    "sub": "12R"
   },
   {
    "no": "12S.1",
    "label": "What type of bank guarantee is required?",
    "type": "choice",
    "options": [
     "Financial",
     "Performance",
     "Bid bond",
     "EMD",
     "Advance payment",
     "Security deposit"
    ],
    "sub": "12S"
   },
   {
    "no": "12S.2",
    "label": "Who is the beneficiary?",
    "type": "text",
    "sub": "12S"
   },
   {
    "no": "12S.3",
    "label": "What validity period is required?",
    "type": "text",
    "sub": "12S"
   },
   {
    "no": "12S.4",
    "label": "Is a claim period required?",
    "type": "yesno",
    "sub": "12S"
   },
   {
    "no": "12S.5",
    "label": "What is the value of the contract or tender? (₹)",
    "type": "amount",
    "sub": "12S"
   },
   {
    "no": "12S.6",
    "label": "What is the last date for submitting the guarantee?",
    "type": "text",
    "sub": "12S"
   },
   {
    "no": "12S.7",
    "label": "Is cash margin available?",
    "type": "yesno",
    "sub": "12S"
   },
   {
    "no": "12S.8",
    "label": "What is the existing bank guarantee limit, if any?",
    "type": "text",
    "sub": "12S"
   },
   {
    "no": "12T.1",
    "label": "Is an inland or an import letter of credit required?",
    "type": "choice",
    "options": [
     "Inland",
     "Import"
    ],
    "sub": "12T"
   },
   {
    "no": "12T.2",
    "label": "Who is the beneficiary or supplier?",
    "type": "text",
    "sub": "12T"
   },
   {
    "no": "12T.3",
    "label": "What goods or services are being purchased?",
    "type": "text",
    "sub": "12T"
   },
   {
    "no": "12T.4",
    "label": "Is a sight or a usance letter of credit required?",
    "type": "choice",
    "options": [
     "Sight",
     "Usance"
    ],
    "sub": "12T"
   },
   {
    "no": "12T.5",
    "label": "What usance period is required?",
    "type": "text",
    "sub": "12T"
   },
   {
    "no": "12T.6",
    "label": "What is the value of the shipment or transaction? (₹)",
    "type": "amount",
    "sub": "12T"
   },
   {
    "no": "12T.7",
    "label": "When is the letter of credit expected to be issued?",
    "type": "text",
    "sub": "12T"
   },
   {
    "no": "12T.8",
    "label": "What is the existing letter of credit limit, if any?",
    "type": "text",
    "sub": "12T"
   },
   {
    "no": "12T.9",
    "label": "Is margin money available?",
    "type": "yesno",
    "sub": "12T"
   },
   {
    "no": "12U.1",
    "label": "Is discounting required against sales invoices or bills of exchange?",
    "type": "choice",
    "options": [
     "Sales invoices",
     "Bills"
    ],
    "sub": "12U"
   },
   {
    "no": "12U.2",
    "label": "Who are the major customers or debtors?",
    "type": "text",
    "sub": "12U"
   },
   {
    "no": "12U.3",
    "label": "What is the average monthly billing? (₹)",
    "type": "amount",
    "sub": "12U"
   },
   {
    "no": "12U.4",
    "label": "What is the average credit period allowed?",
    "type": "text",
    "sub": "12U"
   },
   {
    "no": "12U.5",
    "label": "Are the invoices raised against confirmed purchase orders?",
    "type": "yesno",
    "sub": "12U"
   },
   {
    "no": "12U.6",
    "label": "Are the invoices accepted by the buyer?",
    "type": "yesno",
    "sub": "12U"
   },
   {
    "no": "12U.7",
    "label": "Are the receivables domestic or export?",
    "type": "choice",
    "options": [
     "Domestic",
     "Export"
    ],
    "sub": "12U"
   },
   {
    "no": "12U.8",
    "label": "What is the usual payment cycle?",
    "type": "text",
    "sub": "12U"
   },
   {
    "no": "12U.9",
    "label": "Is there any existing invoice finance arrangement?",
    "type": "text",
    "sub": "12U"
   },
   {
    "no": "12V.1",
    "label": "Is the course in India or abroad?",
    "type": "choice",
    "options": [
     "India",
     "Abroad"
    ],
    "sub": "12V"
   },
   {
    "no": "12V.2",
    "label": "What is the student's age? (years)",
    "type": "number",
    "sub": "12V"
   },
   {
    "no": "12V.3",
    "label": "Which course does the student plan to pursue?",
    "type": "text",
    "sub": "12V"
   },
   {
    "no": "12V.4",
    "label": "Which university or college?",
    "type": "text",
    "sub": "12V"
   },
   {
    "no": "12V.5",
    "label": "Has admission been confirmed?",
    "type": "yesno",
    "sub": "12V"
   },
   {
    "no": "12V.6",
    "label": "What is the total course fee? (₹)",
    "type": "amount",
    "sub": "12V"
   },
   {
    "no": "12V.7",
    "label": "What is the duration of the course? (years)",
    "type": "years",
    "sub": "12V"
   },
   {
    "no": "12V.8",
    "label": "Can collateral security be offered, if required?",
    "type": "yesno",
    "sub": "12V"
   },
   {
    "no": "12V.9",
    "label": "What is the expected date of admission? (month and year)",
    "type": "month",
    "sub": "12V"
   },
   {
    "no": "12W.1",
    "label": "What type of institution is it?",
    "type": "choice",
    "options": [
     "School",
     "College",
     "Other educational institution"
    ],
    "sub": "12W"
   },
   {
    "no": "12W.2",
    "label": "What is the name of the institution?",
    "type": "text",
    "sub": "12W"
   },
   {
    "no": "12W.3",
    "label": "What is the legal constitution of the institution?",
    "type": "text",
    "sub": "12W"
   },
   {
    "no": "12W.4",
    "label": "How many years has the institution been operating?",
    "type": "number",
    "sub": "12W"
   },
   {
    "no": "12W.5",
    "label": "Is the institution recognised or affiliated?",
    "type": "yesno",
    "sub": "12W"
   },
   {
    "no": "12W.6",
    "label": "For what purpose is the funding required?",
    "type": "choice",
    "options": [
     "New school construction",
     "Campus expansion",
     "Classrooms",
     "Laboratory or equipment",
     "Renovation",
     "Existing loan takeover"
    ],
    "sub": "12W"
   },
   {
    "no": "12W.7",
    "label": "What is the total project cost? (₹)",
    "type": "amount",
    "sub": "12W"
   },
   {
    "no": "12W.8",
    "label": "Is the land owned or leased?",
    "type": "choice",
    "options": [
     "Owned",
     "Leased"
    ],
    "sub": "12W"
   },
   {
    "no": "12W.9",
    "label": "Can property be offered as collateral?",
    "type": "yesno",
    "sub": "12W"
   },
   {
    "no": "12W.10",
    "label": "What are the annual fee collections or revenue? (₹)",
    "type": "amount",
    "sub": "12W"
   },
   {
    "no": "12W.11",
    "label": "Are audited financial statements available?",
    "type": "yesno",
    "sub": "12W"
   },
   {
    "no": "12X.1",
    "label": "Which car model is to be purchased?",
    "type": "text",
    "sub": "12X"
   },
   {
    "no": "12X.2",
    "label": "Is the vehicle for personal or commercial use?",
    "type": "choice",
    "options": [
     "Personal",
     "Commercial"
    ],
    "sub": "12X"
   },
   {
    "no": "12X.3",
    "label": "What is the on-road price? (₹)",
    "type": "amount",
    "sub": "12X"
   },
   {
    "no": "12X.4",
    "label": "Which dealer or showroom?",
    "type": "text",
    "sub": "12X"
   },
   {
    "no": "12Y.1",
    "label": "Which vehicle is to be purchased?",
    "type": "text",
    "sub": "12Y"
   },
   {
    "no": "12Y.2",
    "label": "What is the year of manufacture?",
    "type": "number",
    "sub": "12Y"
   },
   {
    "no": "12Y.3",
    "label": "What is the year of registration?",
    "type": "number",
    "sub": "12Y"
   },
   {
    "no": "12Y.4",
    "label": "Is the vehicle being bought from a dealer or an individual?",
    "type": "choice",
    "options": [
     "Dealer",
     "Individual"
    ],
    "sub": "12Y"
   },
   {
    "no": "12Y.5",
    "label": "What is the purchase price? (₹)",
    "type": "amount",
    "sub": "12Y"
   },
   {
    "no": "12Y.6",
    "label": "Where is the vehicle registered?",
    "type": "text",
    "sub": "12Y"
   },
   {
    "no": "12Y.7",
    "label": "Is there an existing loan on the vehicle?",
    "type": "yesno",
    "sub": "12Y"
   },
   {
    "no": "12Z.1",
    "label": "Is the car fully paid for or is a loan still running?",
    "type": "choice",
    "options": [
     "Fully paid",
     "On loan"
    ],
    "sub": "12Z"
   },
   {
    "no": "12Z.2",
    "label": "What is the make and model of the vehicle?",
    "type": "text",
    "sub": "12Z"
   },
   {
    "no": "12Z.3",
    "label": "What is the year of manufacture?",
    "type": "number",
    "sub": "12Z"
   },
   {
    "no": "12Z.4",
    "label": "What is the current market value? (₹)",
    "type": "amount",
    "sub": "12Z"
   },
   {
    "no": "12Z.5",
    "label": "What is the outstanding loan amount, if any? (₹)",
    "type": "amount",
    "sub": "12Z"
   },
   {
    "no": "12Z.6",
    "label": "Which lender holds the current car loan?",
    "type": "text",
    "sub": "12Z"
   },
   {
    "no": "12Z.7",
    "label": "What are the current EMI and rate of interest?",
    "type": "text",
    "sub": "12Z"
   },
   {
    "no": "12Z.8",
    "label": "Who is the registered owner?",
    "type": "text",
    "sub": "12Z"
   },
   {
    "no": "12AA.1",
    "label": "Is the commercial vehicle new or used?",
    "type": "choice",
    "options": [
     "New",
     "Used"
    ],
    "sub": "12AA"
   },
   {
    "no": "12AA.2",
    "label": "What type of vehicle is it?",
    "type": "choice",
    "options": [
     "Heavy truck",
     "Light commercial vehicle",
     "Bus",
     "Tempo",
     "Tractor",
     "Other"
    ],
    "sub": "12AA"
   },
   {
    "no": "12AA.3",
    "label": "What is the make and model of the vehicle?",
    "type": "text",
    "sub": "12AA"
   },
   {
    "no": "12AA.4",
    "label": "What is the cost of the vehicle? (₹)",
    "type": "amount",
    "sub": "12AA"
   },
   {
    "no": "12AA.5",
    "label": "Is the vehicle for the existing business or for fleet expansion?",
    "type": "choice",
    "options": [
     "Own business",
     "Fleet expansion"
    ],
    "sub": "12AA"
   },
   {
    "no": "12AA.6",
    "label": "How many vehicles are currently owned?",
    "type": "number",
    "sub": "12AA"
   },
   {
    "no": "12AB.1",
    "label": "Which financial assets are held?",
    "type": "choice",
    "options": [
     "Mutual funds",
     "Listed shares",
     "Bonds",
     "ETFs",
     "Other eligible securities"
    ],
    "sub": "12AB"
   },
   {
    "no": "12AB.2",
    "label": "What is the approximate current value of the portfolio? (₹)",
    "type": "amount",
    "sub": "12AB"
   },
   {
    "no": "12AB.3",
    "label": "With which bank, demat account or mutual fund platform are they held?",
    "type": "text",
    "sub": "12AB"
   },
   {
    "no": "12AB.4",
    "label": "Is the requirement short term or long term?",
    "type": "choice",
    "options": [
     "Short term",
     "Long term"
    ],
    "sub": "12AB"
   },
   {
    "no": "12AB.5",
    "label": "Which facility structure is preferred?",
    "type": "choice",
    "options": [
     "Overdraft",
     "Term loan",
     "Other"
    ],
    "sub": "12AB"
   },
   {
    "no": "12AB.6",
    "label": "Are the securities held individually or jointly?",
    "type": "choice",
    "options": [
     "Individually",
     "Jointly"
    ],
    "sub": "12AB"
   },
   {
    "no": "12AB.7",
    "label": "Are any of the securities already pledged?",
    "type": "yesno",
    "sub": "12AB"
   },
   {
    "no": "12AB.8",
    "label": "Is a recent portfolio statement available?",
    "type": "yesno",
    "sub": "12AB"
   }
  ]
 },
 {
  "no": 13,
  "title": "Declaration and consent",
  "subs": [],
  "qs": [
   {
    "no": "13.1",
    "label": "Customer has confirmed the details are true and consented to sharing them with banks and NBFCs and to a credit report check?",
    "type": "yesno"
   },
   {
    "no": "13.2",
    "label": "Date of consent",
    "type": "month"
   },
   {
    "no": "13.3",
    "label": "How the consent was given",
    "type": "choice",
    "options": [
     "Website enquiry form",
     "Website second form",
     "Application form",
     "CAM form",
     "In person",
     "Phone call",
     "Email",
     "WhatsApp",
     "Recorded by staff",
     "Other"
    ]
   }
  ]
 }
];
