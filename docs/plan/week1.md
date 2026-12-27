> **SUPERSEDED (efactor/remove-ml, 2026-12-27):** All ML/AI model designs, sidecar (ml/ / ml-service/), experiment logs, LLM/RAG proposals, and metrics in this historical planning document are **superseded and removed**. Residents now pick complaint category and urgency directly, and admins view a deterministic SQL summary (no LLM). See the Decision Record in [docs/architecture.md](../architecture.md#65-decision-record-removal-of-ml-complaint-classifier-ml).

TEAM - 03

WEEK-1: Team charter + problem brief + github repo

# TEAM CHARTER

## CommunityHub – Smart Apartment & Residential Community Management Platform

Week 1 – Kickoff

### 1. Project Purpose

The purpose of this project is to develop CommunityHub, a centralized digital platform that simplifies and automates the daily operations of apartment communities and residential societies. The platform will connect residents, apartment administrators, security guards, maintenance staff, and committee members through a single application. It aims to reduce dependence on disconnected communication channels and manual records while improving convenience, transparency, and operational efficiency.

### 2. Team Members and Roles

| **Team Member** | **Role** | **Responsibilities** |
| --- | --- | --- |
| Gautham | Technical Lead / Architect | Define system architecture, coordinate development, make technical decisions, and manage integration. |
| Nitesh Gujjari | ML Lead | Identify suitable AI use cases, research data and AI approaches, develop and evaluate AI features, and integrate AI capabilities. |
| M Rikesh | Software / Data Engineer | Design and manage the MySQL database, develop backend components and APIs, and support data processing and integration. |
| K Nikitha | QA / Deployment / Product | Define and track product requirements, prepare test cases, validate functionality, report defects, and support deployment. |

### 3. Team Objectives

- Develop a functional prototype for apartment and residential community management.
- Provide role-based features for administrators, residents, security guards, maintenance staff, and committee members.
- Digitize key workflows such as visitor management, complaint tracking, maintenance billing, and amenity booking.
- Explore and evaluate useful AI capabilities, including complaint classification and community assistance.
- Build a secure, responsive web application and deploy a working version.
- Maintain clear project documentation and demonstrate progress through the 12-week program.

### 4. Team Working Agreements

- Communicate progress, challenges, and blockers regularly.
- Divide tasks according to assigned responsibilities.
- Use GitHub Issues to track tasks and bugs.
- Use meaningful commit messages and maintain updated documentation.
- Review code changes before merging whenever practical.
- Protect credentials, resident information, payment records, and other sensitive data.

### 5. GitHub Workflow

Repository: To be added after the Team 3 GitHub repository is created.

1. Create GitHub issues for project tasks.
2. Assign tasks to the appropriate team members.
3. Create feature branches for development.
4. Commit changes with descriptive messages.
5. Review and test changes before merging.
6. Update the README and project documentation regularly.

### 6. Communication and Collaboration

The team will conduct regular progress reviews to discuss completed tasks, upcoming work, technical challenges, and required improvements. Team members will communicate blockers early and coordinate dependencies between frontend, backend, database, testing, and AI work. Important decisions and action items will be documented in the GitHub repository.

### 7. Week 1 Definition of Done

- Team roles and responsibilities are finalized.
- The team charter and project brief are prepared.
- The GitHub repository is created or identified.
- The initial project scope and major user groups are documented.
- Initial development tasks are planned.
- Potential AI use cases and the requirements for evaluating them are identified as next steps.

### 8. Team Commitment

All team members agree to collaborate, communicate effectively, complete assigned responsibilities, maintain code quality, protect project data, and contribute toward delivering a useful and functional CommunityHub platform.

# PROJECT BRIEF

## CommunityHub – Smart Apartment & Residential Community Management Platform

Week 1 – Kickoff

### 1. Project Overview

CommunityHub is a smart, all-in-one digital platform designed to simplify and automate the daily activities of apartment communities and residential societies. Many communities currently rely on WhatsApp groups, phone calls, paper registers, and spreadsheets. These disconnected methods can cause communication gaps, delayed complaint resolution, visitor management difficulties, and problems tracking maintenance payments and shared facilities.

CommunityHub proposes a centralized platform that brings residents, administrators, security guards, maintenance staff, and committee members together.

### 2. Problem Statement

Traditional apartment management processes are often fragmented across manual registers, messaging groups, phone calls, and spreadsheets. As a result, administrators may struggle to maintain accurate resident and payment records, residents may not receive timely updates, security teams may find it difficult to coordinate visitor approvals, and maintenance complaints may not be tracked consistently.

A centralized and role-based digital system can organize these activities and make their status visible to the appropriate users.

### 3. Proposed Solution

The proposed solution is a responsive web-based apartment management application built with React.js, Java Spring Boot, and MySQL. Users will sign in and access features according to their roles.

The system will support resident records, visitor registration and approval, complaint assignment and tracking, maintenance billing records, amenity reservations, announcements, staff information, parking, finance, and document management. AI capabilities will be explored for tasks such as complaint classification, summarization, announcement drafting, and answering common community questions.

### 4. Primary Users

- Apartment Administrators
- Residents (Owners and Tenants)
- Security Guards
- Maintenance Staff
- Apartment Committee Members

### 5. Project Objectives

- Centralize apartment and residential community information.
- Improve communication between residents and administrators.
- Simplify visitor registration, entry records, and resident approval.
- Digitize complaint registration, assignment, and resolution tracking.
- Maintain monthly maintenance bills, payment status, and payment history.
- Manage shared facility reservations and prevent booking conflicts.
- Support staff, parking, financial, announcement, and document management.
- Explore AI features that can assist with complaint handling and common resident queries.
- Develop, test, document, and deploy a functional web application.

### 6. Core Deliverables

1. A documented requirements specification and role-based access plan.
2. A database schema for communities, towers, flats, users, visitors, complaints, payments, bookings, and related records.
3. Backend REST APIs developed using Java Spring Boot.
4. A responsive React.js web application.
5. Authentication and role-based authorization using Spring Security and JWT.
6. Core workflows for residents, visitors, complaints, maintenance, and amenity booking.
7. An evaluated AI feature or prototype, subject to data and feasibility assessment.
8. Testing results, project documentation, and a deployed application.

### 7. Proposed System Workflow

1. Identify apartment management problems and define the project scope.
2. Identify user roles and gather functional and non-functional requirements.
3. Design the application architecture, database schema, and API structure.
4. Implement secure authentication and role-based access control.
5. Develop the React.js frontend and Spring Boot backend.
6. Connect the application to the MySQL database.
7. Implement resident, visitor, complaint, maintenance, and amenity workflows.
8. Explore and integrate suitable AI capabilities.
9. Test the application, validate workflows, and fix identified defects.
10. Deploy the application and collect feedback for improvements.

### 8. Initial Project Scope

**In Scope**

- Requirements analysis and role definition.
- Resident, apartment, and staff record management.
- Visitor registration and approval workflow.
- Complaint creation, assignment, and status tracking.
- Maintenance bill and payment record management.
- Amenity booking and announcement management.
- Database design, REST API development, and responsive frontend.
- Authentication, authorization, testing, documentation, and deployment.
- Feasibility assessment and prototype development of selected AI features.

**Future Extension**

Future enhancements may include a dedicated mobile application, online payment gateway integration, QR-code visitor passes, English and Telugu multilingual support, smart notifications, IoT-enabled access systems, and advanced AI-powered community assistance.

### 9. Technology Stack

| **Component** | **Proposed Technology** |
| --- | --- |
| Frontend | React.js |
| Backend | Java Spring Boot |
| Database | MySQL |
| Authentication and Security | Spring Security and JWT |
| AI Integration | LLM API / suitable ML approach |
| API Communication | REST APIs |
| Version Control | Git and GitHub |
| Deployment | Cloud hosting |

### 10. AI Validation and Evaluation

The team will select AI tasks based on feasibility, available data, and practical value. For complaint classification, evaluation may include accuracy, precision, recall, F1-score, and a confusion matrix, with particular attention to class imbalance and the cost of misclassification.

For an AI assistant, testing will consider answer relevance, factual correctness, privacy, and whether responses stay within approved community information. AI-generated outputs will be treated as assistance and may require human review before operational use.

### 11. Risks and Mitigation

| **Risk** | **Mitigation** |
| --- | --- |
| Incomplete or inconsistent resident data | Define required fields, validate inputs, and test data imports before use. |
| Unauthorized access to resident information | Apply authentication, role-based permissions, secure password hashing, and access checks. |
| Visitor approval or notification delays | Provide clear request statuses and test notification and fallback workflows. |
| Incorrect maintenance or payment records | Validate entries, maintain transaction history, and restrict sensitive operations. |
| Amenity booking conflicts | Check availability on the server and prevent overlapping confirmed bookings. |
| Limited or unsuitable AI data | Start with a small, clearly scoped AI feature and document data limitations. |
| Incorrect AI-generated responses | Evaluate outputs, restrict the assistant to approved information, and include human oversight. |
| Deployment or integration issues | Use environment-based configuration, integration tests, logs, and a documented deployment process. |

### 12. Week 1 Milestones

- Finalize the project problem statement and objectives.
- Define team roles and responsibilities.
- Prepare the team charter and project brief.
- Create or identify the GitHub repository and add the initial README.
- Identify the main user roles and initial project scope.
- List potential AI use cases for further feasibility assessment.

### 13. GitHub Repository

Repository: https://github.com/NITESHSA1/Community-hub

### 14. Limitations

CommunityHub is a prototype intended to support residential community operations. It is not a substitute for emergency services, physical security procedures, or authorized human decision-making. Real payment processing, identity verification, visitor authorization, and handling of sensitive resident information will require additional security, compliance, and operational validation before real-world deployment. AI-generated classifications, summaries, and responses may be inaccurate and should be reviewed where they affect important decisions.
