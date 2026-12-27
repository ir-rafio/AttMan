# AttMan

AttMan is an attendance manager that records class attendance with single-use paper slips. The teacher prints slips with QR codes and gives one to each student in class. The student scans it, picks their name, and sees their attendance record.

- The data is in a private Google Sheet.
- A Google Apps Script web app checks and records the claims.
- The claim, view and teacher pages are a static website, hosted on GitHub Pages.
- On the teacher page, you edit the attendance, print slips and export a CSV. Python scripts can do the same jobs.

## How it looks

The teacher prints and cuts out the slips:

![Three printed slips, marked OK, LATE and EXCUSED, each with a QR code and a link](docs/slips.png)

A student scans one, selects their ID, confirms it, and sees their record:

|                                          Select your ID                                          |                                                   Confirm                                                    |                                        Slip claimed                                         |                                         Attendance record                                          |
| :----------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------: |
| <img src="docs/claim.png" width="200" alt="Claim page with a dropdown of student IDs and names"> | <img src="docs/confirm.png" width="200" alt="The same slip asking the student to confirm their name and ID"> | <img src="docs/stamp.png" width="200" alt="Claimed slip stamped OK with the date and time"> | <img src="docs/record.png" width="200" alt="Attendance record with a coloured box for each class"> |

Classes and attendance are edited like a spreadsheet. Nothing is saved until Submit is pressed:

![Attendance sheet with students as rows and classes as columns, with three cells selected and changed to Late](docs/teacher-sheet.png)

|                                                   Home page                                                    |                                                     Print slips                                                     |
| :------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------: |
| <img src="docs/teacher-courses.png" width="400" alt="Home page with a list of courses and a list of students"> | <img src="docs/teacher-slips.png" width="400" alt="Printable A4 page of slips, each with a QR code under its text"> |

All names, IDs and tokens in the pictures are made up.

## Setup

You need a Google account, a GitHub account and Python 3.10 or later.

### 1. Get the code

Fork this repository, or copy it into your own, and clone it. Then, in its folder:

```
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
python3 -c "import secrets; print(secrets.token_urlsafe(32))"
```

On Windows, use `.venv\Scripts\` instead of `.venv/bin/`. On Ubuntu and Debian, the first command may need `sudo apt install python3-venv`.

The last command prints a random admin key. Put it in `.env` as `ADMIN_KEY`. Never commit or share it.

### 2. Create the Sheet

1. Create a blank Google Sheet and keep it private.
2. Set your time zone in **File > Settings**. Expiry times and absences depend on it.
3. Open **Extensions > Apps Script**. Replace the code with `apps-script/Code.gs` and save.
4. Choose `setupSheet` in the function list, click **Run** and approve the permissions. It creates the five tabs. The log shows the time zone, so check that it is right.

### 3. Deploy the Apps Script

1. In **Project Settings > Script Properties**, add `ADMIN_KEY` with the same key as in `.env`.
2. Choose **Deploy > New deployment > Web app**. Set **Execute as** to **Me** and **Who has access** to **Anyone**.
3. Put the URL ending in `/exec` in `config.js` as `APPS_SCRIPT_URL`.

If **Anyone** is not offered, your organisation has restricted it. Use a personal Google account.

After changing `Code.gs`, paste it again and use **Deploy > Manage deployments > Edit > New version**. This keeps the same URL.

### 4. Publish the website

1. Put the site's address in `config.js` as `SITE_URL`, such as `https://username.github.io/repository`.
2. Commit and push.
3. On GitHub, open **Settings > Pages** and deploy from the root folder of your main branch.
4. Open `SITE_URL/connection-test/`. It should say **PASSED**.
5. Open `SITE_URL/teacher/` and log in with your admin key.

To try the site on your own computer first, run `python3 -m http.server 8000 --bind 127.0.0.1` and open <http://localhost:8000/connection-test/>. Keep the `--bind` part: without it, other people on your network can download your `.env`.

## Using it

Open `SITE_URL/teacher/` and log in with your admin key.

1. Use **Add course** and **Add students** on the home page. You can paste students from a spreadsheet: ID, then name.
2. Open the course. Use **Enroll students** to add students by ID, and **Add class** to add one class or a weekly series. Students see the course name, so include the course code in it.
3. Change statuses by clicking a cell. Drag, or use Shift and Ctrl, to select several, then press O, L, E or A for OK, Late, Excused or Absent.
4. Press **Submit** to save. If a student claimed a slip while you were editing, nothing is saved: the page shows what changed, and you submit again.

### For each class

1. Press the printer button above the class and choose how many slips of each type you need. They work as soon as they are created, and expire 48 hours after the class day ends unless you change it.
2. Print them on A4 paper at 100% scale. There are 20 slips per page. **Print again** gives you the same slips until one of them is claimed.
3. Give exactly one slip to each student who is present.
4. Destroy the slips that are left, and note how many of each type you gave out.
5. Later, check that there are not more claims of each type than slips you gave out.

### Statuses

| Status            | Meaning                                      |
| ----------------- | -------------------------------------------- |
| ok, late, excused | The student claimed a slip of that type      |
| absent            | The class day has passed without a claim     |
| pending           | The class is today and there is no claim yet |
| upcoming          | The class is in the future                   |

There is no combined "present" total, so you can decide how to count each status.

### Special cases

- **Lost slip, no phone, or excused absence:** set the status on the teacher page.
- **Misspelled name:** press the pencil button beside the student on the home page. You can also remove a student there, which deletes their attendance in every course.
- **Student left the course:** press × beside their name in the course, then Submit. Their attendance is kept, and comes back if you enroll them again.
- **Wrong student or type:** correct both cells on the teacher page. To keep the slip's link working, change its row in the `attendance` tab instead.
- **Setting Absent** deletes the student's attendance for that class. Their slip stops working too.
- **Removing a class** also deletes its attendance and slips.
- **Cancel an unused slip:** in the Sheet's `attendance` tab, change its `Expires At` to a past time. Search for the first few characters after `?t=` in its link.

In Excel, open an exported CSV with **Data > From Text/CSV** and set the ID column to text. Otherwise IDs lose their leading zeros.

### Scripts

The same jobs from the command line:

```
.venv/bin/python scripts/addCourse.py "CSE 101 Introduction to Programming" "Fall 2026"
.venv/bin/python scripts/addStudent.py 001234001 "Student Name"
.venv/bin/python scripts/addEnrollment.py COURSE_ID 001234001 001234002
.venv/bin/python scripts/addClass.py COURSE_ID "Loops" 2026-12-27
.venv/bin/python scripts/generateTokens.py CLASS_ID OK 40 --expires "2026-12-30 17:00"
.venv/bin/python scripts/addAttendance.py CLASS_ID 001234001 EXCUSED
.venv/bin/python scripts/viewCourseRecord.py COURSE_ID
```

`addCourse` and `addClass` print the ID they generate. PDFs and CSVs are saved in `output/`.

## Security and privacy

Slips contain long random tokens that only work if they are in your Sheet, and each can be claimed once. The website contains no secrets or student data. The teacher page keeps the admin key only in the open browser tab, until you log out or close it. Some limits remain:

- A student can give their slip to someone else, but loses their own attendance.
- A student can pick the wrong name. You have to correct it.
- Anyone with an unclaimed, unexpired slip can see the names and IDs of that course's students.
- Anyone with the link of a claimed slip can see that student's record for the course.
- Slip PDFs and exported CSVs are private. Git ignores them, but take care where you copy them.

If the admin key leaks, replace it in both `.env` and Script Properties.

## Tests

With Node.js 22 or later: `node --test tests/*.test.mjs`

## License

[MIT](LICENSE). The DejaVu fonts in `scripts/fonts/` have [their own license](scripts/fonts/LICENSE.txt).
