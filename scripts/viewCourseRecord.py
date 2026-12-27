import argparse
import csv

from client import call_admin, output_path, run


def write_csv(path, record):
    with open(path, "w", newline="", encoding="utf-8-sig") as file:
        writer = csv.writer(file)
        writer.writerow(["ID", "Name"] + [
            f"{cls['name']} ({cls['date']})" for cls in record["classes"]])
        for student in record["students"]:
            writer.writerow([student["id"], student["name"], *student["statuses"]])


def main():
    parser = argparse.ArgumentParser(description="Save a course's attendance as a CSV.")
    parser.add_argument("courseId")
    args = parser.parse_args()
    record = call_admin("getCourseRecord", courseId=args.courseId)
    path = output_path(f"record-{args.courseId}.csv")
    write_csv(path, record)
    print(f"Saved {len(record['students'])} students and {len(record['classes'])} classes: {path}")


if __name__ == "__main__":
    run(main)
