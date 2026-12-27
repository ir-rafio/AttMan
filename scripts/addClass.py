import argparse

from client import ID_LENGTH, call_admin, random_string, run


def main():
    parser = argparse.ArgumentParser(description="Add a class to a course.")
    parser.add_argument("courseId")
    parser.add_argument("name")
    parser.add_argument("date", help="such as 2026-01-31")
    parser.add_argument("--id", help="class ID (default: random)")
    args = parser.parse_args()
    cls = call_admin("addClass", id=args.id or random_string(ID_LENGTH),
                     name=args.name, courseId=args.courseId, date=args.date)
    print(f"Added class {cls['name']} on {cls['date']}. Class ID: {cls['id']}")


if __name__ == "__main__":
    run(main)
