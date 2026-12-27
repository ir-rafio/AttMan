import argparse

from client import ID_LENGTH, call_admin, random_string, run


def main():
    parser = argparse.ArgumentParser(description="Add a course.")
    parser.add_argument("name")
    parser.add_argument("description", nargs="?", default="")
    parser.add_argument("--id", help="course ID (default: random)")
    args = parser.parse_args()
    course = call_admin("addCourse", id=args.id or random_string(ID_LENGTH),
                        name=args.name, description=args.description)
    print(f"Added course {course['name']}. Course ID: {course['id']}")


if __name__ == "__main__":
    run(main)
