import argparse

from client import call_admin, run


def main():
    parser = argparse.ArgumentParser(description="Add a student.")
    parser.add_argument("studentId")
    parser.add_argument("name")
    args = parser.parse_args()
    student = call_admin("addStudent", id=args.studentId, name=args.name)
    print(f"Added student {student['name']} ({student['id']}).")


if __name__ == "__main__":
    run(main)
