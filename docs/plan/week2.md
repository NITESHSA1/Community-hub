TEAM-03

WEEK 2: REQUIREMENTS AND METRICS

Project: CommunityHub – Smart Apartment & Residential Community Management Platform

## 1. Objective

The objective of Week 2 is to identify the target users of CommunityHub, understand their needs, define the business problem, establish functional and non-functional requirements, document project constraints and assumptions, and determine measurable success criteria for the platform.

## 2. Problem Statement

Apartment and residential community operations are often managed through separate WhatsApp groups, phone calls, paper registers, and spreadsheets. This can lead to missed announcements, delays in visitor approvals, difficulty tracking complaints, unclear maintenance records, booking conflicts, and limited visibility into community activities.

CommunityHub aims to provide a centralized web platform where residents, administrators, security guards, maintenance staff, and committee members can manage common community activities. The platform will organize information, simplify workflows, and provide clear status updates. AI-assisted features may help classify complaints, answer frequently asked questions, summarize feedback, and draft announcements, while final decisions remain with authorized users.

## 3. Target Users

### 3.1 Residents (Owners and Tenants)

View community announcements and important updates.

Register visitors or respond to visitor approval requests.

Submit complaints and track their status.

View maintenance bills and payment records.

Request bookings for shared amenities.

Access community documents and relevant notifications.

### 3.2 Administrators and Committee Members

Manage resident information, roles, and community records.

Publish announcements and share important documents.

Monitor complaints, maintenance activities, and amenity bookings.

Review maintenance billing and payment records.

View community activity summaries and operational reports.

### 3.3 Security Guards

Register visitor entry and exit details.

Verify visitor information and approval status.

View relevant visitor instructions and resident details.

Maintain accurate visitor records.

### 3.4 Maintenance Staff

View assigned complaints and maintenance requests.

Update work progress and completion status.

Record maintenance actions and relevant notes.

Communicate status updates to administrators and residents.

## 4. Business Goals

Centralize apartment and residential community operations in one platform.

Improve communication between residents, administrators, security, and maintenance staff.

Make visitor registration and approval more organized.

Provide transparent complaint submission and tracking.

Organize maintenance billing, payment records, and community documents.

Reduce conflicts in shared amenity bookings.

Use AI assistance to reduce repetitive administrative work where appropriate.

Improve visibility into community activities through clear dashboards and reports.

## 5. Functional Requirements

| **ID** | **Requirement** | **Description** | **Priority** |
| --- | --- | --- | --- |
| FR-01 | User Authentication | Allow authorized users to register or sign in and access features according to their assigned role. | High |
| FR-02 | Role-Based Access | Provide appropriate permissions for Admin, Resident, Security Guard, Maintenance Staff, and Committee Member roles. | High |
| FR-03 | Resident Management | Allow administrators to add, view, update, and manage resident and household information. | High |
| FR-04 | Visitor Management | Allow visitor details to be registered and visitor approvals or entry status to be recorded. | High |
| FR-05 | Complaint Management | Allow residents to submit complaints and authorized staff to assign, update, and close them. | High |
| FR-06 | Announcements | Allow authorized users to publish community announcements and residents to view them. | High |
| FR-07 | Maintenance Records | Display maintenance bills and maintain payment status or payment records. | High |
| FR-08 | Amenity Booking | Allow residents to request shared facility bookings and help prevent overlapping approved bookings. | Medium |
| FR-09 | Staff Management | Maintain staff details and support assignment or tracking of maintenance tasks. | Medium |
| FR-10 | Notifications | Show relevant updates for visitor approvals, complaints, bookings, bills, and announcements. | Medium |
| FR-11 | AI Assistance | Support selected AI tasks such as complaint classification, FAQ responses, summaries, or announcement drafting. | Medium |
| FR-12 | Dashboard and Reports | Display role-appropriate summaries of complaints, visitors, bookings, and community operations. | Medium |

## 6. Non-Functional Requirements

### Performance

Load common dashboard pages and records within an acceptable response time for the prototype.

Process normal user requests without unnecessary delays.

Keep AI-assisted requests within practical response-time limits where an external AI service is used.

### Reliability

Handle missing, invalid, or unexpected user input gracefully.

Prevent duplicate or conflicting amenity booking records where applicable.

Provide meaningful error messages when an operation fails.

### Usability

Use a clear, responsive interface suitable for residents and staff with different levels of technical experience.

Make important actions such as visitor approval and complaint tracking easy to find.

Display statuses and notifications in understandable language.

### Security and Privacy

Protect account credentials and use secure authentication practices.

Restrict access to personal, financial, visitor, and administrative information according to user roles.

Avoid exposing sensitive resident information to unauthorized users.

Use secure configuration for API keys and other credentials.

### Maintainability

Organize frontend, backend, database, and AI components into understandable modules.

Document installation, configuration, APIs, and deployment procedures.

Use version control and a consistent development workflow.

### Scalability

Design the system so that additional apartments, residents, facilities, and modules can be supported later.

Keep the architecture open to future mobile application and external service integration.

## 7. Project Constraints

Limited project development time and team resources.

Availability of realistic sample data for residents, visitors, complaints, bills, and bookings.

Privacy requirements limit the use of real resident and visitor information during development.

Integration with online payment gateways, access-control devices, or smart gates may require external accounts, approvals, and additional resources.

AI output quality depends on the quality of prompts, available context, and the selected AI service.

External AI services may have usage limits, costs, or network dependency.

Deployment capabilities depend on the selected hosting platform and its resource limits.

The prototype may not include full legal, accounting, or physical security-system integration.

## 8. Success Criteria and Metrics

| **Metric** | **Purpose** | **Initial Success Criterion** |
| --- | --- | --- |
| Authentication Success | Checks whether valid users can sign in and access permitted features. | All agreed authentication test cases pass. |
| Role Permission Accuracy | Checks whether each role can access only its authorized functions. | All agreed role-access test cases pass. |
| Visitor Workflow Completion | Checks whether visitor details can be registered and approval or entry status recorded. | All agreed visitor workflow tests pass. |
| Complaint Workflow Completion | Checks whether complaints can be submitted, assigned, updated, and closed. | All agreed complaint workflow tests pass. |
| Booking Conflict Handling | Checks whether overlapping amenity bookings are identified or prevented. | All agreed booking conflict tests pass. |
| Record Accuracy | Checks whether resident, visitor, maintenance, and payment records are saved and displayed correctly. | All agreed data validation and record tests pass. |
| Notification Delivery | Checks whether relevant in-app updates appear for supported events. | All agreed notification tests pass. |
| AI Feature Quality | Reviews whether AI-generated classifications, answers, summaries, or drafts are useful and relevant. | Evaluate using a prepared set of sample inputs and document incorrect or unsuitable outputs. |
| Dashboard Functionality | Checks whether role-specific summaries and key information are displayed correctly. | All agreed dashboard tests pass. |
| Deployment Verification | Checks whether the application can be accessed in its deployment environment. | Complete a documented end-to-end demonstration. |

Note: Numerical performance targets will be finalized after the core workflows and test cases are agreed. AI output quality will be reviewed using representative sample inputs and human assessment. The prototype will not treat AI-generated content as an automatic approval or final decision.

## 9. Assumptions

The team can develop and test a web application using the selected technology stack.

Initial development will use sample or synthetic community data rather than real sensitive resident information.

Users will be assigned appropriate roles by an administrator.

The prototype will focus on core community workflows before advanced integrations.

AI features will assist users and staff but will not independently make security, financial, or administrative decisions.

Online payments, QR visitor passes, IoT devices, and smart-gate integration may be considered future extensions.

## 10. Week 2 Deliverables

Defined target users and their needs.

Documented business goals and problem statement.

Functional and non-functional requirements.

Identified project constraints and assumptions.

Defined success criteria and evaluation metrics.

Initial requirements ready for conversion into GitHub Issues.

## 11. Conclusion

The Week 2 requirements and metrics establish a clear and measurable direction for CommunityHub. These requirements will guide the design of the database, backend APIs, user interface, role-based access, AI-assisted features, testing, and deployment in subsequent weeks.
